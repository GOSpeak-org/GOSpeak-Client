/**
 * LOCKED JOIN ORCHESTRATOR
 *
 * Do NOT modify this file for SFU provider adaptation (LiveKit).
 * Provider-specific connect targets, token fields, etc. belong in:
 * - app/web/src/components/room/session/providers.ts
 * - app/web/src/components/room/session/runVoiceJoin.ts
 * - packages/sfu-client/*
 * - app/web/src/api/sfu.ts
 *
 * This hook only owns: token query, session phase, abort/teardown lifecycle, UI state.
 * SFU adaptation changes that touch this file are rejected.
 *
 * React 版：与 Solid 版语义 1:1 对应——
 * - createSignal → useSessionReducer/useRef
 * - createEffect(on(tokenQuery.data)) → token 数据到达时的 useEffect
 * - createEffect(session 解构) → session/selectedRoom 变化的 useEffect
 */

import type { SFUClient } from "@gospeak/sfu-client/types";
import { useQuery } from "@tanstack/react-query";
import { toast } from "@gospeak/components";
import { useCallback, useEffect, useRef, useState } from "react";
import { localizedApiMessage } from "@gospeak/api-client";
import { getJoinToken, resolveSFUProvider } from "@gospeak/api-client/sfu";
import {
	type AudioHandlerDeps,
	cleanupAudioHandler,
	getAudioContext,
	setupAudioHandler,
} from "@gospeak/voice";
import { speakingStore } from "@/stores/speakingStore";
import { useVoiceChatStore } from "@/stores/voiceChatStore";
import { EVENTS } from "@gospeak/realtime/events";
import { useAudioDeviceStore } from "@/stores/audioDeviceStore";
import {
	connectWithLock,
	onRoomKicked,
	onVoiceSessionRebuild,
} from "@/socket/lifecycle";
import { socketStore, useSocketStore } from "@/stores/socketStore";
import { useDomainStore } from "@/stores/domainStore";
import { useUserStore } from "@/stores/userStore";
import { loadSfuClient } from "@/utils/sfuClient";
import { getVoiceProviderAdapter } from "../session/providers";
import {
	createVoiceJoinCoordinator,
	runVoiceJoin,
	VoiceJoinAbortError,
} from "../session/runVoiceJoin";
import {
	type Session,
	clearReconnectingToast,
	showReconnectingToast,
} from "../session/voiceSessionUi";
import {
	isVoiceInteractive,
	isVoiceLoading,
	type VoicePhase,
	voicePhaseLabel,
} from "../session/voiceSessionTypes";
import type { VoiceJoinCoordinator } from "../session/runVoiceJoin";
import { t } from "@gospeak/i18n";

/**
 * 音频播放层与信令面的唯一接缝。
 *
 * `@gospeak/voice` 不依赖任何 store：活跃说话者、本地发言、成员音量/静音与用户提示
 * 全部在这里注入，从而拆掉 `socketStore → socketEvents → 音频层 → socketStore` 的模块环。
 */
const audioHandlerDeps: AudioHandlerDeps = {
	onActiveSpeakers: speakingStore.set,
	/** 成员音量/静音的持久化事实源在 voiceChatStore。 */
	getMemberAudioState: (identity) =>
		useVoiceChatStore.getState().otherMemberState[identity],
	/** 设备切换失败的提示走统一 toast（去重由 toast 层负责）。 */
	notify: (message) => toast.error(message),
	onLocalSpeaking: (speaking) => {
		const room = socketStore.currentRoom();
		if (!room) return;
		socketStore.getSocket().emitFireAndForget(EVENTS.MEMBER_SPEAKING, {
			room,
			domain_uuid: socketStore.currentDomainUUID() ?? undefined,
			speaking,
		});
	},
};

export function useVoiceSession() {
	const selectedRoom = useSocketStore((s) => s.selectedRoomInfo);
	// 域切换不会改变 selectedRoom 的引用（切域只写 domainStore），必须直接订阅
	// 当前域，否则跨域语音会话不会清理。
	const currentDomainUUID = useDomainStore((s) => s.currentDomainUUID);
	const [session, setSession] = useState<Session | null>(null);

	// refs 保存可变编排状态（与 Solid 版闭包变量一一对应）
	const joinAbortControllerRef = useRef<AbortController | null>(null);
	const activeJoinClientRef = useRef<SFUClient | null>(null);
	// join 状态机片段：生命周期跟随本 session 实例，同目标 join 进行中复用同一 promise
	const joinCoordinatorRef = useRef<VoiceJoinCoordinator | null>(null);
	if (!joinCoordinatorRef.current) {
		joinCoordinatorRef.current = createVoiceJoinCoordinator();
	}
	const leavingRef = useRef(new WeakSet<SFUClient>());
	const reconnectingClientsRef = useRef(new WeakSet<SFUClient>());
	// 媒体单独掉线时的自动重进次数（有上限，防止抖动循环）；join 成功/重连成功后归零。
	const mediaRejoinAttemptsRef = useRef(0);
	// session 的镜像 ref：回调里读取最新值，避免闭包过期
	const sessionRef = useRef<Session | null>(null);
	sessionRef.current = session;

	const abortCurrentJoin = useCallback(() => {
		joinAbortControllerRef.current?.abort();
		joinAbortControllerRef.current = null;
	}, []);

	const tokenQuery = useQuery({
		queryKey: ["token", selectedRoom?.domain_uuid, selectedRoom?.name],
		enabled: !!selectedRoom,
		queryFn: async ({ signal }) => {
			const room = useSocketStore.getState().selectedRoomInfo;
			if (!room) {
				throw new Error("room is missing");
			}
			return getJoinToken(
				{
					room: room.name,
					identity: useUserStore.getState().user?.name ?? "",
					password: (room as { _password?: string })._password,
					domain_uuid: room.domain_uuid,
				},
				signal,
			);
		},
		retry: false,
		staleTime: 5 * 60 * 1000,
		// 关键：禁止窗口重新聚焦 / 网络重连时自动 refetch。
		// tokenQuery.data 变化会触发下面的 join effect 拆掉当前 LiveKit 会话并重进；
		// 若允许 focus/reconnect 自动 refetch，用户切到别的标签页久了再回来（token 已 stale）
		// 就会被「踢出房间 + 自动重进」。会话恢复只走显式的 refetch()（信令重连自愈、
		// 媒体掉线自动重进、provider 切换、手动重试）。
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	});

	// 信令重连后的自愈（会话生命周期，不属于 provider 适配）：
	// 断网时 LiveKit 可能和信令一起掉，此时 session 为 null 或 failed，
	// 重连成功后重新取一次 token 触发完整 re-join。
	// 媒体还活着的情况不在这里处理——那由 socketStore 把信令面的房间注册补回来即可。
	const connected = useSocketStore((s) => s.connected);
	const wasConnectedRef = useRef(connected);
	useEffect(() => {
		const was = wasConnectedRef.current;
		wasConnectedRef.current = connected;
		if (was || !connected || !selectedRoom) return;
		const status = sessionRef.current?.status;
		if (!sessionRef.current || status === "failed") {
			void tokenQuery.refetch();
		}
	}, [connected, selectedRoom, tokenQuery]);

	const phase: VoicePhase = session?.status ?? "idle"; // VoiceChat 加载条件：
	// - 通用：phase interactive（ready/media_ready/reconnecting）
	// - 媒体先就绪：client 挂上即加载（interactiveAfterMedia），不堵信令
	const isJoined = (() => {
		const s = session;
		if (
			s?.client &&
			s.status !== "failed" &&
			s.status !== "leaving" &&
			s.provider &&
			getVoiceProviderAdapter(s.provider).interactiveAfterMedia
		) {
			return true;
		}
		return isVoiceInteractive(phase);
	})();
	const isReconnecting = phase === "reconnecting";
	const isLoading = !isJoined && isVoiceLoading(phase);
	const phaseLabel = voicePhaseLabel(phase);
	const currentRoom = session?.roomName ?? null;
	const sfuClient = session?.client ?? null;
	const error = session?.error ?? null;

	/**
	 * 拆除媒体会话。**音频播放层的生命周期 == client 生命周期**：
	 * 解绑只在这里发生，散落的 cleanupAudioHandler() 调用点迟早漏一个。
	 */
	const teardownClient = useCallback(async (client: SFUClient) => {
		if (leavingRef.current.has(client)) return;
		leavingRef.current.add(client);
		reconnectingClientsRef.current.delete(client);
		cleanupAudioHandler();
		await client.leaveRoom().catch(() => {});
		await client.destroy().catch(() => {});
		if (activeJoinClientRef.current === client) {
			activeJoinClientRef.current = null;
		}
	}, []);

	const teardownSession = useCallback(
		async (sess: Session | null) => {
			clearReconnectingToast();
			if (sess) {
				setSession((cur) =>
					// signal 是每次 join 的唯一标识；对象身份会因下面的 leaving 状态
					// 更新而变化，不能用 cur === sess 判断，否则最终永远清不掉 session。
					cur?.signal === sess.signal
						? { ...cur, status: "leaving", error: null }
						: cur,
				);
			}
			const client = sess?.client ?? activeJoinClientRef.current;
			if (client) {
				await teardownClient(client);
			}
			if (sess) {
				await socketStore
					.leaveRoom(sess.roomName, sess.domain_uuid)
					.catch(() => {});
			}
			setSession((cur) => (sess && cur?.signal === sess.signal ? null : cur));
			socketStore.clearCurrentRoom();
			socketStore.setCurrentSFUProvider(undefined);
		},
		[teardownClient],
	);

	// selectedRoom 清空：abort + teardown（对应 Solid effect 1）
	useEffect(() => {
		if (!selectedRoom) {
			abortCurrentJoin();
			const toTeardown =
				sessionRef.current?.client ?? activeJoinClientRef.current;
			if (toTeardown) void teardownClient(toTeardown);
			setSession(null);
			socketStore.clearCurrentRoom();
			socketStore.setCurrentSFUProvider(undefined);
		}
	}, [selectedRoom, abortCurrentJoin, teardownClient]);

	// 域切换时清理跨域会话（对应 Solid effect 2）
	useEffect(() => {
		const domain = currentDomainUUID ?? undefined;
		const sess = sessionRef.current;
		if (sess?.domain_uuid && sess.domain_uuid !== domain) {
			// 真正拆掉媒体会话，而不是只退业务房；teardownSession 幂等，重复调用安全。
			void teardownSession(sess);
		}
		if (selectedRoom && (selectedRoom.domain_uuid || "") !== (domain || "")) {
			socketStore.clearSelectedRoom();
		}
	}, [currentDomainUUID, selectedRoom, teardownSession]);

	// token 到达 → 发起 join（对应 Solid effect on(tokenQuery.data)）
	// 依赖数组已完整覆盖 tokenQuery.data / abortCurrentJoin / teardownClient / teardownSession，
	// 以及媒体掉线自动重进用到的 tokenQuery.refetch（react-query 的 refetch 引用稳定）。
	// 无需 lint suppression（此处原有的失效 eslint 注释已删除）。
	useEffect(() => {
		const data = tokenQuery.data;
		if (!data) return;

		abortCurrentJoin();

		const controller = new AbortController();
		joinAbortControllerRef.current = controller;
		const { signal } = controller;

		const provider = resolveSFUProvider(data);
		socketStore.setCurrentSFUProvider(provider);
		const roomPassword = (
			useSocketStore.getState().selectedRoomInfo as {
				_password?: string;
			} | null
		)?._password;
		const audioSettings = useAudioDeviceStore.getState();
		const newRoom = data.room;
		const prev = sessionRef.current;
		const prevClient = activeJoinClientRef.current;

		// 切房：立即退旧业务房（信令面马上发，不阻塞新 join）。
		// 旧媒体拆除：切房时与新 join 并行（runVoiceJoin.teardownPrevious），
		// 同房重触发仍串行，避免同一 identity 在旧会话未退干净时重连同一房间。
		const newDomain =
			useSocketStore.getState().selectedRoomInfo?.domain_uuid ??
			socketStore.currentDomainUUID() ??
			undefined;
		const roomChanged =
			!!prev &&
			(prev.roomName !== newRoom ||
				(prev.domain_uuid || "") !== (newDomain || ""));
		if (roomChanged) {
			void socketStore
				.leaveRoom(prev.roomName, prev.domain_uuid)
				.catch(() => {});
		}

		// 立即把 session 切到新房 resolving，UI 显示新房
		setSession({
			roomName: newRoom,
			domain_uuid: newDomain,
			client: null,
			signal,
			status: "resolving",
			provider,
			error: null,
		});

		void (async () => {
			let createdClient: SFUClient | null = null;
			try {
				// 同房重触发（token 刷新 / 媒体掉线重进）先退旧 client，
				// 避免同一身份在两个连接上重复进场。
				if (prevClient && !roomChanged) {
					await teardownClient(prevClient);
					activeJoinClientRef.current = null;
				}
				if (signal.aborted) return;

				const { client, provider: joinedProvider } = await runVoiceJoin(data, {
					loadClient: loadSfuClient,
					coordinator: joinCoordinatorRef.current ?? undefined,
					// 音频绑定与 client 引用同源：凡被 setupAudio 绑过音频的 client
					// 都必须能被 teardown 路径回收，否则 abort 落在 onClientReady
					// 之前就会留下一个绑着音频的孤儿 client。
					setupAudio: (client) => {
						createdClient = client;
						activeJoinClientRef.current = client;
						setupAudioHandler(client, audioHandlerDeps);
					},
					joinSignalRoom: (room, password, domain_uuid) =>
						socketStore.joinRoom(room, password, domain_uuid),
					connectSignal: (workerUrl) => connectWithLock(workerUrl),
					getCurrentRoom: () => {
						const room = socketStore.currentRoom();
						const domain = socketStore.currentDomainUUID();
						if (!room) return null;
						const meta = socketStore
							.rooms()
							.find(
								(r) =>
									r.name === room && (r.domain_uuid || "") === (domain || ""),
							);
						return {
							room,
							domain_uuid: domain ?? undefined,
							type: meta?.type,
						};
					},
					rejoinTextRoom: (room, domain_uuid) =>
						socketStore
							.joinRoom(room, undefined, domain_uuid)
							.then(() => undefined),
					// 切房：旧 client 拆除与新房 join 并行，只启动不等待。
					// 旧房信令离开已在上方先行发出，因果顺序仍是"先离开旧房、再进入新房"；
					// LiveKit 断连在弱网下可能长时间不返回，不能让它阻塞新房间。
					teardownPrevious:
						prevClient && roomChanged
							? () => {
									const tearingDown = teardownClient(prevClient);
									activeJoinClientRef.current = null;
									return tearingDown;
								}
							: undefined,
					joinSignalSfu: (room, stream, domain_uuid) =>
						socketStore.joinRoomSFU(room, stream, domain_uuid),
					onPhase: (nextPhase) => {
						if (signal.aborted) return;
						setSession((s) =>
							s && s.roomName === newRoom && s.signal === signal
								? { ...s, status: nextPhase, error: null }
								: s,
						);
					},
					// 通用 media 完成回调：挂 client 到 session。
					// media_ready 时 VoiceChat/audio bridge 需要 client 已就绪。
					onClientReady: (client, joinedProvider) => {
						if (signal.aborted) return;
						mediaRejoinAttemptsRef.current = 0;
						socketStore.setCurrentSFUProvider(joinedProvider);
						const whipReady =
							!!getVoiceProviderAdapter(joinedProvider).interactiveAfterMedia;
						// interactiveAfterMedia：client 挂上即 media_ready，VoiceChat 可加载。
						// 否则：只挂 client，phase 仍由 onPhase 推进。
						setSession((s) =>
							s && s.roomName === newRoom && s.signal === signal
								? {
										...s,
										client,
										provider: joinedProvider,
										...(whipReady ? { status: "media_ready" as const } : {}),
										error: null,
									}
								: s,
						);
					},
					audioOptions: {
						// 应用持有唯一 AudioContext：输出设备切换与自动播放解锁都落在这一棵图上
						audioContext: getAudioContext(),
						audioCapture: {
							deviceId: audioSettings.selectedAudioInput || undefined,
							echoCancellation: audioSettings.echoCancellation,
							noiseSuppression: audioSettings.noiseSuppression,
							autoGainControl: audioSettings.autoGainControl,
							voiceIsolation: audioSettings.voiceIsolation,
							sampleRate: audioSettings.sampleRate,
							sampleSize: audioSettings.sampleSize,
							channelCount: audioSettings.stereo ? 2 : 1,
						},
						publishAudio: {
							maxBitrate: audioSettings.audioBitrate,
							dtx: audioSettings.dtx,
							red: audioSettings.red,
							forceStereo: audioSettings.stereo,
						},
					},
					socket: socketStore.getSocket(),
					password: roomPassword,
					signal,
				});
				if (signal.aborted) {
					void teardownClient(client);
					return;
				}

				createdClient = client;
				const joinedClient = client;
				activeJoinClientRef.current = joinedClient;
				socketStore.setCurrentSFUProvider(joinedProvider);

				// join 全部成功后才挂断连/重连回调，避免连接阶段瞬态误报
				joinedClient.onDisconnected((info) => {
					if (signal.aborted) return;
					const cur = sessionRef.current;
					// 仅当当前 session 仍指向该 client 且处于活跃态才视为异常断连
					if (cur?.client !== joinedClient) return;
					if (
						cur?.status !== "ready" &&
						cur?.status !== "media_ready" &&
						cur?.status !== "reconnecting" &&
						!reconnectingClientsRef.current.has(joinedClient)
					) {
						return;
					}
					// 媒体单独掉线（信令 WS 仍在线）且为可恢复原因时，自动重取 token 重新加入，
					// 覆盖「LiveKit 重启/ICE 失败但 WS 未断」场景：此时 connected 不会翻转，
					// 原有重连自愈不会触发。次数上限避免抖动循环。
					const socketOnline = useSocketStore.getState().connected;
					if (
						socketOnline &&
						!info?.unrecoverable &&
						mediaRejoinAttemptsRef.current < 3
					) {
						mediaRejoinAttemptsRef.current += 1;
						reconnectingClientsRef.current.delete(joinedClient);
						console.warn(
							"[RoomDetail] SFU media dropped while signaling online, auto re-join",
							info,
						);
						setSession((s) =>
							s && s.client === joinedClient
								? { ...s, status: "reconnecting", error: null }
								: s,
						);
						void (async () => {
							await teardownClient(joinedClient);
							if (signal.aborted) return;
							void tokenQuery.refetch();
						})();
						return;
					}
					console.warn("[RoomDetail] SFU disconnected unexpectedly", info);
					const disconnectedMsg =
						info?.reason === "DUPLICATE_IDENTITY"
							? t("该账号已在其他设备加入此房间")
							: t("连接已断开");
					reconnectingClientsRef.current.delete(joinedClient);
					setSession((s) =>
						s && s.client === joinedClient
							? { ...s, status: "failed", error: disconnectedMsg }
							: s,
					);
					// phase effect 会清 reconnecting toast
					toast.error(disconnectedMsg);
					if (cur) void teardownSession(cur);
				});
				joinedClient.onReconnecting?.(() => {
					if (signal.aborted) return;
					const cur = sessionRef.current;
					if (cur?.client !== joinedClient) return;
					if (
						cur?.status !== "ready" &&
						cur?.status !== "media_ready" &&
						cur?.status !== "reconnecting"
					) {
						return;
					}
					reconnectingClientsRef.current.add(joinedClient);
					setSession((s) =>
						s && s.client === joinedClient
							? { ...s, status: "reconnecting", error: null }
							: s,
					);
					// toast 由 phase effect 统一展示
				});
				joinedClient.onReconnected?.(() => {
					if (signal.aborted) return;
					const cur = sessionRef.current;
					if (cur?.client !== joinedClient) return;
					// 用 WeakSet 标记，规避 session status 尚未 flush 时的漏清
					const wasReconnecting =
						reconnectingClientsRef.current.has(joinedClient) ||
						cur?.status === "reconnecting";
					reconnectingClientsRef.current.delete(joinedClient);
					mediaRejoinAttemptsRef.current = 0;
					if (!wasReconnecting) {
						clearReconnectingToast();
						return;
					}
					setSession((s) =>
						s && s.client === joinedClient
							? { ...s, status: "ready", error: null }
							: s,
					);
					clearReconnectingToast();
					toast.success(t("已重连"));
				});

				setSession({
					roomName: newRoom,
					domain_uuid: newDomain,
					client: createdClient,
					signal,
					status: "ready",
					provider: joinedProvider,
					error: null,
				});
			} catch (err) {
				if (
					signal.aborted ||
					err instanceof VoiceJoinAbortError ||
					(err instanceof Error && err.name === "AbortError")
				) {
					if (createdClient) {
						void teardownClient(createdClient);
						activeJoinClientRef.current = null;
					}
					return;
				}
				console.error("[RoomDetail] createSFUClient / joinRoom failed:", err);
				const message =
					err instanceof Error && err.message ? err.message : t("加入房间失败");
				setSession((s) =>
					s && s.roomName === newRoom
						? { ...s, status: "failed", error: message, client: null }
						: s,
				);
				toast.error(
					message === t("加入房间失败")
						? message
						: t("加入房间失败：{{message}}", { message: message }),
				);
				if (createdClient) {
					void teardownClient(createdClient);
					if (activeJoinClientRef.current === createdClient) {
						activeJoinClientRef.current = null;
					}
				}
			}
		})();
	}, [
		tokenQuery.data,
		abortCurrentJoin,
		teardownClient,
		teardownSession,
		tokenQuery.refetch,
	]);

	// token 查询失败（对应 Solid effect on tokenQuery.isError）
	useEffect(() => {
		if (!tokenQuery.isError) return;
		const tokenError = tokenQuery.error as {
			response?: { data?: { msg?: string } };
			message?: string;
		} | null;
		const rawMsg = tokenError?.response?.data?.msg || tokenError?.message || "";
		if (rawMsg.includes("room is full")) {
			toast.error(t("房间已满，无法加入"));
			socketStore.clearSelectedRoom();
			return;
		}
		if (rawMsg) {
			// 后端错误码（如 sfu error）先翻成用户能看懂的文案，不把开发者术语直接弹给用户。
			const msg = localizedApiMessage(tokenQuery.error, "") || rawMsg;
			toast.error(t("加入房间失败：{{msg}}", { msg }));
			setSession((s) =>
				s
					? { ...s, status: "failed", error: msg }
					: {
							roomName: useSocketStore.getState().selectedRoomInfo?.name ?? "",
							domain_uuid:
								useSocketStore.getState().selectedRoomInfo?.domain_uuid ??
								socketStore.currentDomainUUID() ??
								undefined,
							client: null,
							signal: new AbortController().signal,
							status: "failed",
							error: msg,
						},
			);
		}
	}, [tokenQuery.isError, tokenQuery.error]);

	// toast 生命周期以 phase 为准：离开 reconnecting 必关，避免回调漏清
	useEffect(() => {
		if (isReconnecting) {
			showReconnectingToast();
		} else {
			clearReconnectingToast();
		}
	}, [isReconnecting]);

	const handleManualLeave = useCallback(async () => {
		abortCurrentJoin();
		// teardownSession 已覆盖「session 为空但 join 中途 client 仍在」的分支，
		// 并统一清理 currentRoom / SFU provider，这里不再叠第二层兜底。
		await teardownSession(sessionRef.current);
		socketStore.clearSelectedRoom();
	}, [abortCurrentJoin, teardownSession]);

	// 被踢时复用手动离开逻辑：abort 进行中 join + teardown 媒体 + 清状态
	useEffect(() => {
		const dispose = onRoomKicked(() => {
			void handleManualLeave();
		});
		return dispose;
	}, [handleManualLeave]);

	// SFU provider 切换的原地重建（providerReload rejoin 路径触发）：
	// 保持 selectedRoom 意图不清，拆掉旧 provider 的媒体会话并 refetch token，
	// 走完整 rejoin 在新 provider 上重建；joinSignal 会等 socket 重连完成。
	useEffect(() => {
		const dispose = onVoiceSessionRebuild(() => {
			abortCurrentJoin();
			const cur = sessionRef.current;
			const toTeardown = cur?.client ?? activeJoinClientRef.current;
			if (toTeardown) void teardownClient(toTeardown);
			activeJoinClientRef.current = null;
			setSession(null);
			void tokenQuery.refetch();
		});
		return dispose;
	}, [abortCurrentJoin, teardownClient, tokenQuery]);

	return {
		selectedRoom,
		phase,
		sfuClient,
		isJoined,
		isReconnecting,
		isLoading,
		phaseLabel,
		currentRoom,
		error,
		handleManualLeave,
		retry: () => void tokenQuery.refetch(),
		teardownSession,
	};
}
