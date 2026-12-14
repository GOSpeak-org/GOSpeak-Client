import { useEffect, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { t } from "@gospeak/i18n";

/** 只取生成 accelerator 需要的字段，便于纯函数单测。 */
export type KeyEventLike = Pick<
	KeyboardEvent,
	"key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
>;

/**
 * JS KeyboardEvent.key → mygo accelerator 命名键。
 * 只收录 mygo `internal/accelerator.parseKey` 认识的键；Arrow* 改成 Up/Down
 * 等，是因为 mygo 的 namedKeys 用的是后者。
 */
const NAMED_KEYS: Record<string, string> = {
	" ": "Space",
	escape: "Escape",
	esc: "Escape",
	tab: "Tab",
	enter: "Enter",
	return: "Enter",
	backspace: "Backspace",
	delete: "Delete",
	del: "Delete",
	insert: "Insert",
	ins: "Insert",
	home: "Home",
	end: "End",
	pageup: "PageUp",
	pagedown: "PageDown",
	arrowup: "Up",
	arrowdown: "Down",
	arrowleft: "Left",
	arrowright: "Right",
	capslock: "CapsLock",
	numlock: "NumLock",
	scrolllock: "ScrollLock",
	volumeup: "VolumeUp",
	volumedown: "VolumeDown",
	volumemute: "VolumeMute",
	medianexttrack: "MediaNextTrack",
	mediaprevioustrack: "MediaPreviousTrack",
	mediastop: "MediaStop",
	mediaplaypause: "MediaPlayPause",
	printscreen: "PrintScreen",
};

/** 这些键本身只是修饰键，按下不算一次快捷键。 */
const MODIFIER_KEYS = new Set(["control", "shift", "alt", "meta", "altgraph"]);

/**
 * 从键盘事件生成 mygo accelerator 字符串（Electron 风格）。
 * 修饰键顺序固定 Super→Ctrl→Alt→Shift→主键，与 mygo `String()` 一致。
 * 纯修饰键或不认识的键返回 null，调用方据此保持捕获态。
 */
export function eventToAccelerator(e: KeyEventLike): string | null {
	const lower = e.key.toLowerCase();
	if (MODIFIER_KEYS.has(lower)) return null;

	let key: string;
	if (e.key === "+") {
		key = "+";
	} else if (/^f\d{1,2}$/.test(lower)) {
		const n = Number(lower.slice(1));
		key = n >= 1 && n <= 24 ? `F${n}` : "";
	} else if (NAMED_KEYS[lower]) {
		key = NAMED_KEYS[lower];
	} else if (Array.from(e.key).length === 1) {
		key = e.key.toUpperCase();
	} else {
		key = "";
	}
	if (!key) return null;

	const mods: string[] = [];
	if (e.metaKey) mods.push("Super");
	if (e.ctrlKey) mods.push("Ctrl");
	if (e.altKey) mods.push("Alt");
	if (e.shiftKey) mods.push("Shift");
	return [...mods, key].join("+");
}

/**
 * 点击输入框进入捕获态，按下组合键即提交并退出；Esc 取消、Backspace 清空、
 * 失焦退出捕获态（不提交）。捕获态屏蔽事件，避免触发宿主已注册的全局快捷键。
 */
export function HotkeyCapture({
	value,
	placeholder,
	onCommit,
}: {
	value: string;
	placeholder: string;
	onCommit: (v: string) => void;
}) {
	const [capturing, setCapturing] = useState(false);
	const [draft, setDraft] = useState(value);

	// 只跟随外部 value，不受 capturing 变化影响：提交后立即显示新 draft。
	useEffect(() => setDraft(value), [value]);

	const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
		if (!capturing) return;
		e.preventDefault();
		e.stopPropagation();

		if (e.key === "Escape") {
			setDraft(value);
			setCapturing(false);
			return;
		}
		if (
			e.key === "Backspace" &&
			!e.ctrlKey &&
			!e.metaKey &&
			!e.altKey &&
			!e.shiftKey
		) {
			setDraft("");
			setCapturing(false);
			onCommit("");
			return;
		}
		const accel = eventToAccelerator(e);
		if (accel) {
			setDraft(accel);
			setCapturing(false);
			onCommit(accel);
		}
	};

	const capture = () => setCapturing(true);

	return (
		<input
			type="text"
			readOnly
			value={capturing ? t("按下组合键…") : draft}
			placeholder={placeholder}
			aria-label={t("快捷键")}
			className={`border-border bg-card h-9 w-full cursor-pointer rounded-sm border px-2 text-sm ${
				capturing ? "border-primary ring-primary/30 ring-2" : ""
			}`}
			onClick={capture}
			onFocus={capture}
			onKeyDown={onKeyDown}
			onBlur={() => setCapturing(false)}
		/>
	);
}
