import { useEffect, useState } from "react";
import { useTextRoomStore } from "@/stores/textRoomStore";
import {
	activeTypingIdentities,
	roomTypingKey,
	useTypingStore,
} from "@/stores/typingStore";
import { useUserStore } from "@/stores/userStore";
import { t } from "@gospeak/i18n";

/**
 * 当前活跃（非自己、未过期）输入者中最早的过期时间；没有则返回 null。
 * 展示侧据此只排一个 setTimeout，到点重算下一轮，而不是每秒轮询。
 */
export function nextTypingExpiry(
	byRoom: Record<string, Record<string, number>>,
	key: string,
	selfIdentity: string,
	now = Date.now(),
): number | null {
	const entry = byRoom[key];
	if (!entry) return null;
	let next: number | null = null;
	for (const [identity, expiresAt] of Object.entries(entry)) {
		if (identity === selfIdentity || expiresAt <= now) continue;
		if (next === null || expiresAt < next) next = expiresAt;
	}
	return next;
}

/**
 * 当前文字房输入区上方的「谁正在输入」条。
 * 只在最近一个 TTL 到期时排一次定时器，到点重算；无输入时不重渲染，
 * 也不发任何网络请求。
 */
export default function TypingIndicator() {
	const byRoom = useTypingStore((s) => s.byRoom);
	const roomName = useTextRoomStore((s) => s.textRoomName);
	const domainUUID = useTextRoomStore((s) => s.textRoomDomainUUID);
	const self = useUserStore((s) => s.user?.name ?? "");
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		if (!roomName) return;
		const next = nextTypingExpiry(
			byRoom,
			roomTypingKey(roomName, domainUUID),
			self,
			now,
		);
		if (next === null) return;
		// 只等到最近一个 TTL 到期；到点 setNow 触发重算，再排下一次。
		// 没有活跃输入者时不排定时器，也不产生任何重渲染。
		const timer = window.setTimeout(
			() => setNow(Date.now()),
			Math.max(0, next - Date.now()),
		);
		return () => window.clearTimeout(timer);
	}, [byRoom, roomName, domainUUID, self, now]);

	if (!roomName) return null;
	const names = activeTypingIdentities(
		byRoom,
		roomTypingKey(roomName, domainUUID),
		self,
		now,
	);
	if (names.length === 0) return null;

	const label =
		names.length === 1
			? t("{{p0}} 正在输入…", { p0: names[0] })
			: names.length <= 3
				? t("{{p0}} 正在输入…", { p0: names.join("、") })
				: t("{{p0}} 人正在输入…", { p0: names.length });

	return (
		<div
			className="text-muted-foreground flex h-5 shrink-0 items-center gap-1.5 px-4 text-xs"
			aria-live="polite"
		>
			<span className="flex items-center gap-0.5" aria-hidden="true">
				<span className="bg-primary/70 size-1 animate-pulse rounded-full" />
				<span className="bg-primary/70 size-1 animate-pulse rounded-full [animation-delay:150ms]" />
				<span className="bg-primary/70 size-1 animate-pulse rounded-full [animation-delay:300ms]" />
			</span>
			<span className="truncate">{label}</span>
		</div>
	);
}
