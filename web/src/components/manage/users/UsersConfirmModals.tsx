import type { BackendUser } from "@gospeak/api-client/auth";
import ConfirmModal from "@/components/common/ConfirmModal";

export interface DeleteModalState {
	target: BackendUser | null;
	error: string;
	loading: boolean;
	onClose: () => void;
	onConfirm: () => void;
}

export interface MuteModalState {
	open: boolean;
	userId: string;
	userMap: Map<string, string>;
	permanent: boolean;
	duration: number;
	error: string;
	loading: boolean;
	onClose: () => void;
	onConfirm: () => void;
}

export interface BanModalState {
	target: BackendUser | null;
	error: string;
	loading: boolean;
	onClose: () => void;
	onConfirm: () => void;
}

export function UsersConfirmModals({
	deleteModal,
	muteModal,
	banModal,
}: {
	deleteModal: DeleteModalState;
	muteModal: MuteModalState;
	banModal: BanModalState;
}) {
	return (
		<>
			<ConfirmModal
				open={!!deleteModal.target}
				title="删除用户"
				message={
					<span>
						确认删除用户
						{deleteModal.target
							? `「${deleteModal.target.display_name || deleteModal.target.name}」`
							: ""}
						？该用户的账号与登录凭据将被永久移除，此操作不可恢复。
						{deleteModal.error && (
							<span className="text-destructive mt-2 block">
								{deleteModal.error}
							</span>
						)}
					</span>
				}
				confirmText="永久删除"
				confirmPhrase={
					deleteModal.target
						? deleteModal.target.display_name || deleteModal.target.name
						: undefined
				}
				loading={deleteModal.loading}
				onClose={deleteModal.onClose}
				onConfirm={deleteModal.onConfirm}
			/>

			<ConfirmModal
				open={muteModal.open}
				title="禁言用户"
				message={
					<span>
						确认对「
						{muteModal.userMap.get(muteModal.userId) ?? `#${muteModal.userId}`}
						」
						{muteModal.permanent
							? "永久禁言"
							: `禁言 ${Math.max(1, Math.round(muteModal.duration / 60))} 分钟`}
						？该用户在禁言期间无法发言，可在下方列表提前解除。
						{muteModal.error && (
							<span className="text-destructive mt-2 block">
								{muteModal.error}
							</span>
						)}
					</span>
				}
				confirmText="禁言"
				loading={muteModal.loading}
				onClose={muteModal.onClose}
				onConfirm={muteModal.onConfirm}
			/>

			<ConfirmModal
				open={!!banModal.target}
				title="封禁用户"
				message={
					<span>
						确认封禁「
						{banModal.target?.display_name ||
							banModal.target?.name ||
							`#${banModal.target?.uuid.slice(0, 8) ?? ""}`}
						」？封禁后该用户无法登录与访问，请在「封禁管理」页解除。
						{banModal.error && (
							<span className="text-destructive mt-2 block">
								{banModal.error}
							</span>
						)}
					</span>
				}
				confirmText="封禁"
				loading={banModal.loading}
				onClose={banModal.onClose}
				onConfirm={banModal.onConfirm}
			/>
		</>
	);
}
