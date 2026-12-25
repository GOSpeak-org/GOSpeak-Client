import { t } from "@gospeak/i18n";

function toDate(value: string | number | null | undefined): Date | null {
	if (value === null || value === undefined || value === "") return null;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return null;
	return date;
}

function pad(value: number): string {
	return value < 10 ? `0${value}` : String(value);
}

/** 日期分隔条文案：2026年11月10日 */
export function formatDateLabel(
	value: string | number | null | undefined,
): string {
	const date = toDate(value);
	if (!date) return "";
	return t("{{p0}}年{{p1}}月{{p2}}日", {
		p0: date.getFullYear(),
		p1: date.getMonth() + 1,
		p2: date.getDate(),
	});
}

/** 消息条右下角的小字时间：只给 HH:mm（跨天由日期分隔条说明）。 */
export function formatClock(value: string | number | null | undefined): string {
	const date = toDate(value);
	if (!date) return "";
	return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 用于分组的稳定键：YYYY-MM-DD（本地时区） */
export function dayKey(value: string | number | null | undefined): string {
	const date = toDate(value);
	if (!date) return "";
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
