import type { BackendUser } from "@gospeak/api-client/auth";
import {
	Button,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@gospeak/components";
import { ManageSection } from "@/components/manage/ManageShell";
import MuteDurationPicker from "@/components/manage/MuteDurationPicker";
import { Gavel } from "lucide-react";
import { NONE_USER } from "./shared";
import { t } from "@gospeak/i18n";

export interface QuickMuteValue {
	userId: string;
	duration: number;
	permanent: boolean;
	reason: string;
}

export function QuickMuteForm({
	users,
	userMap,
	value,
	submitting,
	onChange,
	onConfirm,
}: {
	users: BackendUser[];
	userMap: Map<string, string>;
	value: QuickMuteValue;
	submitting: boolean;
	onChange: (patch: Partial<QuickMuteValue>) => void;
	onConfirm: () => void;
}) {
	return (
		<ManageSection
			title={t("快速禁言")}
			description={t("选择用户与时长后立即生效")}
			actions={
				<Button
					type="button"
					variant="destructive"
					disabled={!value.userId || submitting}
					onClick={onConfirm}
				>
					<Gavel size={16} />
					{t("确认禁言")}
				</Button>
			}
		>
			<div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(280px,340px)_minmax(220px,280px)_minmax(200px,260px)]">
				<div>
					<label
						className="text-muted-foreground mb-1 block py-1 text-xs font-medium"
						htmlFor="mute-user"
					>
						{t("用户")}
					</label>
					<Select
						value={value.userId === "" ? NONE_USER : value.userId}
						onValueChange={(next) =>
							onChange({ userId: next === NONE_USER ? "" : next })
						}
					>
						<SelectTrigger id="mute-user" className="h-9 max-md:min-h-11">
							<SelectValue placeholder={t("选择用户")} />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={NONE_USER}>{t("选择用户")}</SelectItem>
							{users.map((u) => (
								<SelectItem key={u.uuid || u.id} value={u.uuid}>
									{u.display_name || u.name} ({u.name})
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<div className="border-border bg-muted/40 text-muted-foreground mt-3 rounded-lg border px-3 py-2 text-xs">
						{value.userId
							? `将禁言：${userMap.get(value.userId) ?? `#${value.userId}`}`
							: t("请先选择要禁言的用户")}
					</div>
				</div>

				<div className="min-w-0">
					<div className="text-muted-foreground mb-1 py-1 text-xs font-medium">
						{t("禁言时长")}
					</div>
					<MuteDurationPicker
						permanent={value.permanent}
						duration={value.duration}
						onChange={(next) =>
							onChange({ permanent: next.permanent, duration: next.duration })
						}
					/>
				</div>

				<div>
					<label
						className="text-muted-foreground mb-1 block py-1 text-xs font-medium"
						htmlFor="mute-reason"
					>
						{t("原因")}
					</label>
					<input
						id="mute-reason"
						type="text"
						className="border-input bg-card text-foreground focus-visible:ring-ring placeholder:text-faint-foreground flex h-9 max-md:min-h-11 w-full rounded-sm border px-3 text-sm focus-visible:outline-none focus-visible:ring-2"
						placeholder={t("违规发言")}
						value={value.reason}
						onChange={(e) => onChange({ reason: e.currentTarget.value })}
					/>
				</div>
			</div>
		</ManageSection>
	);
}
