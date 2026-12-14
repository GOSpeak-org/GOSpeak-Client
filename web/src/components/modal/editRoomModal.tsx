import { Dialog, DialogContent, DialogTitle, toast } from "@gospeak/components";
import { X } from "lucide-react";
import type { RoomRecord } from "@gospeak/api-client/room";
import { updateRoom } from "@gospeak/api-client/room";
import { Form, type FormFieldConfig } from "@/components/form";
import {
	editRoomLimitSchema,
	fieldError,
	roomDescriptionSchema,
	roomNameSchema,
} from "@/utils/formSchemas";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

interface EditRoomModalProps {
	open: boolean;
	room: RoomRecord;
	onClose: () => void;
	onSaved: (room: RoomRecord) => void | Promise<void>;
}

export default function EditRoomModal({
	open,
	room,
	onClose,
	onSaved,
}: EditRoomModalProps) {
	const isText = room.type === "text";
	const fields: FormFieldConfig[] = [
		{
			name: "name",
			label: t("房间名称"),
			type: "text",
			placeholder: t("请输入房间名称"),
			required: true,
			validation: (v: string) => fieldError(roomNameSchema, v),
		},
		...(isText
			? []
			: [
					{
						name: "limit",
						label: t("人数上限"),
						type: "number" as const,
						required: true,
						validation: (v: number) => fieldError(editRoomLimitSchema, v),
					},
				]),
		{ name: "audio_only", label: t("仅语音模式"), type: "switch" },
		{ name: "allow_audience", label: t("允许旁听"), type: "switch" },
		{
			name: "description",
			label: t("房间说明"),
			type: "textarea",
			placeholder: t("选填，用于说明当前房间的主题或规则"),
			validation: (v: string) => fieldError(roomDescriptionSchema, v),
		},
	];

	async function handleSubmit(formValues: Record<string, any>) {
		try {
			const updated = await updateRoom({
				id: room.id,
				name: formValues.name.trim(),
				description: formValues.description.trim(),
				limit: isText ? 0 : formValues.limit,
				audio_only: formValues.audio_only,
				allow_audience: formValues.allow_audience,
			});
			await onSaved(updated);
			toast.success(t("已更新房间: {{p0}}", { p0: updated.name }));
			onClose();
		} catch (error) {
			toastActionError(error, t("更新房间失败"));
		}
	}

	if (!open) return null;

	return (
		<Dialog open onOpenChange={(v) => !v && onClose()}>
			<DialogContent
				showClose={false}
				className="flex max-h-[100dvh] max-w-xl flex-col gap-0 overflow-hidden rounded-lg p-0"
			>
				<button
					type="button"
					className="hover:bg-muted absolute top-2 right-2 z-10 flex size-9 cursor-pointer items-center justify-center rounded-full border-0"
					onClick={onClose}
					aria-label={t("关闭")}
				>
					<X size={16} />
				</button>
				<div className="border-border shrink-0 border-b px-6 py-5">
					<DialogTitle className="text-lg font-semibold">
						{t("编辑房间")}
					</DialogTitle>
					<p className="text-muted-foreground mt-1 text-sm">
						{t("修改房间名称、说明与接入策略。")}
						{isText ? t("文字房不限制人数。") : t("语音房可设置人数上限。")}
						{t("密码不在本页修改。")}
					</p>
				</div>
				<div className="grid min-h-0 flex-1 gap-6 overflow-y-auto px-6 py-5">
					<Form
						fields={fields}
						defaultValues={{
							name: room.name,
							description: room.description,
							limit: room.limit,
							audio_only: room.audio_only,
							allow_audience: room.allow_audience,
						}}
						formClassName="grid gap-2 md:grid-cols-2 md:gap-x-4"
						submitButtonText={t("保存修改")}
						onCancel={onClose}
						onSubmit={handleSubmit}
					/>
				</div>
			</DialogContent>
		</Dialog>
	);
}
