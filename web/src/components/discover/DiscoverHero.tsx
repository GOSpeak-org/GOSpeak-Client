import { toast } from "@gospeak/components";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Loader2, Search, Shuffle } from "lucide-react";
import { useState } from "react";
import { connect } from "@/hooks/useConnection";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { socketStore, useSocketStore } from "@/stores/socketStore";
import { t } from "@gospeak/i18n";

interface DiscoverHeroProps {
	value: string;
	onChange: (value: string) => void;
	onSubmit: (event: React.FormEvent) => void;
}

const ROOMS_WAIT_TIMEOUT_MS = 4000;
const POLL_INTERVAL_MS = 100;

function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 等信令连上（/discover 直开时 socket 可能还没连）；超时返回 false。 */
function ensureConnected(): Promise<boolean> {
	if (socketStore.connected()) return Promise.resolve(true);
	return new Promise((resolve) => {
		let settled = false;
		const finish = (ok: boolean) => {
			if (settled) return;
			settled = true;
			window.clearTimeout(timer);
			off();
			resolve(ok);
		};
		const off = socketStore.onConnected(() => finish(true));
		const timer = window.setTimeout(() => finish(false), ROOMS_WAIT_TIMEOUT_MS);
		connect();
	});
}

/** 为指定域拉一次房间列表并等结果回填（listRooms 同步把 roomsLoading 置 true）。 */
async function loadRoomsForDomain(): Promise<void> {
	if (!(await ensureConnected())) return;
	socketStore.listRooms();
	const deadline = Date.now() + ROOMS_WAIT_TIMEOUT_MS;
	while (useSocketStore.getState().roomsLoading && Date.now() < deadline) {
		await sleep(POLL_INTERVAL_MS);
	}
}

function joinableRooms(domainUUID: string) {
	return socketStore
		.rooms()
		.filter(
			(room) =>
				room.count < room.limit && (room.domain_uuid || "") === domainUUID,
		);
}

export default function DiscoverHero(props: DiscoverHeroProps) {
	const navigate = useNavigate();
	const myDomainUUIDs = useDomainStore((s) => s.myDomainUUIDs);
	const lastDomainUUID = useDomainStore((s) => s.currentDomainUUID);
	const [findingRoom, setFindingRoom] = useState(false);

	// 新设备本地没有「上次访问的域」时退回第一个已加入的域；一个域都没加入时
	// 不渲染两个域内快捷入口，避免「前往我的域」/「随机加入房间」必然落到提示。
	const targetDomainUUID = lastDomainUUID ?? myDomainUUIDs[0] ?? null;
	const hasDomain = targetDomainUUID !== null;

	const handleJoinRandom = async () => {
		if (!targetDomainUUID || findingRoom) return;
		let candidates = joinableRooms(targetDomainUUID);
		if (candidates.length === 0) {
			// 直接打开 /discover 时没进过域页：信令可能未连、房间列表没拉过。
			// 先把这个域记为当前域（listRooms 读它），连上后补拉一次再挑。
			setFindingRoom(true);
			try {
				if (domainStore.state.currentDomainUUID !== targetDomainUUID) {
					domainStore.setCurrentDomain(targetDomainUUID);
				}
				await loadRoomsForDomain();
				candidates = joinableRooms(targetDomainUUID);
			} finally {
				setFindingRoom(false);
			}
		}
		if (candidates.length === 0) {
			toast.warning(t("当前域没有可加入的房间"));
			return;
		}
		const target = [...candidates].sort((a, b) => b.count - a.count)[0];
		socketStore.selectRoom(target);
		if (target.domain_uuid)
			navigate({
				to: "/domain/$domainUUID",
				params: { domainUUID: target.domain_uuid },
			});
		else navigate({ to: "/discover" });
	};

	const handleGoDomain = () => {
		if (!targetDomainUUID) return;
		domainStore.setCurrentDomain(targetDomainUUID);
		navigate({
			to: "/domain/$domainUUID",
			params: { domainUUID: targetDomainUUID },
		});
	};

	const chipClass =
		"border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/20 inline-flex h-8 max-sm:min-h-11 cursor-pointer items-center gap-1.5 rounded-pill border px-3 text-xs transition-colors disabled:cursor-default disabled:opacity-60";

	return (
		<section className="bg-primary relative overflow-hidden rounded-panel px-6 py-5 md:px-8">
			<div
				className="pointer-events-none absolute inset-0 opacity-30"
				aria-hidden="true"
				style={{
					backgroundImage:
						"linear-gradient(to right, color-mix(in oklab, var(--primary-foreground) 12%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, var(--primary-foreground) 12%, transparent) 1px, transparent 1px)",
					backgroundSize: "32px 32px",
					// ui-token-ignore: mask 仅取 alpha 通道，black 表示完全不透明，不承载可见颜色
					maskImage: "linear-gradient(to bottom, black, transparent 85%)",
				}}
			/>
			<div
				className="bg-primary-foreground/10 pointer-events-none absolute -top-20 -right-16 size-72 rounded-full blur-2xl"
				aria-hidden="true"
			/>
			<div className="bg-primary-foreground/5 pointer-events-none absolute -right-10 bottom-0 size-48 rounded-full blur-xl" />
			<div className="relative">
				<h1 className="text-primary-foreground text-xl font-bold">
					{t("找到你的下一个语音房")}
				</h1>
				<p className="text-muted-primary-foreground mt-0.5 text-sm text-balance">
					{t("搜索公开语音域，或粘贴好友的邀请码即刻加入")}
				</p>
				<form onSubmit={props.onSubmit} className="mt-3 flex max-w-xl gap-2">
					<input
						type="text"
						value={props.value}
						onChange={(e) => props.onChange(e.currentTarget.value)}
						placeholder={t("搜索公开域或粘贴邀请码…")}
						aria-label={t("搜索公开域或输入邀请码")}
						className="border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground placeholder:text-faint-primary-foreground h-9 min-w-0 flex-1 rounded-field border px-3 text-sm outline-none"
					/>
					<button
						type="submit"
						className="bg-primary-foreground text-primary inline-flex h-9 max-sm:min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-field px-4 text-sm font-medium transition-opacity hover:opacity-90"
					>
						<Search size={16} />
						{t("搜索")}
					</button>
				</form>
				{hasDomain && (
					<div className="mt-3 flex flex-wrap gap-2">
						<button
							type="button"
							className={chipClass}
							onClick={() => void handleJoinRandom()}
							disabled={findingRoom}
						>
							{findingRoom ? (
								<Loader2 size={16} className="animate-spin" />
							) : (
								<Shuffle size={16} />
							)}
							{t("随机加入房间")}
						</button>
						<button
							type="button"
							className={chipClass}
							onClick={handleGoDomain}
						>
							<ArrowUpRight size={16} />
							{t("前往我的域")}
						</button>
					</div>
				)}
			</div>
		</section>
	);
}
