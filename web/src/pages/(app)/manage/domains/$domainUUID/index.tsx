import { Skeleton } from "@gospeak/components";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import AsyncState from "@/components/common/AsyncState";
import { ErrorBoundary } from "@/components/common/errorBoundary";
import { useKeepAlivePath } from "@/components/common/keepAliveOutlet";
import { DomainConfirmModals } from "@/components/manage/domain/ConfirmModals";
import { MembersPanel } from "@/components/manage/domain/MembersPanel";
import { JoinRequestsPanel } from "@/components/manage/domain/JoinRequestsPanel";
import { RoomLayoutPanel } from "@/components/manage/domain/RoomLayoutPanel";
import { RolesPanel } from "@/components/manage/domain/RolesPanel";
import { RoomsPanel } from "@/components/manage/domain/RoomsPanel";
import { SettingsPanel } from "@/components/manage/domain/SettingsPanel";
import { ManageHeader, ManagePage } from "@/components/manage/ManageShell";
import CreateRoomModal from "@/components/modal/createRoomModal";
import EditRoomModal from "@/components/modal/editRoomModal";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { useUserStore } from "@/stores/userStore";
import { hasDomainPermission } from "@/access/domainPermissions";
import { hasPermission } from "@/access/permissions";
import { domainUUIDFromManagePath } from "@/utils/domainUUID";
import { useDomainMembers } from "./hooks/useDomainMembers";
import { useDomainRoles } from "./hooks/useDomainRoles";
import { useDomainRooms } from "./hooks/useDomainRooms";
import { useDomainSettings } from "./hooks/useDomainSettings";
import { useJoinRequests } from "./hooks/useJoinRequests";
import { t } from "@gospeak/i18n";

export {
	type DomainFormErrors,
	validateDomainForm,
} from "./hooks/useDomainSettings";

export const Route = createFileRoute("/(app)/manage/domains/$domainUUID/")({
	component: RouteComponent,
	staticData: {
		title: t("域管理"),
	},
});

export function RouteComponent() {
	// 从保活页自己的路径读而非 Route.useParams()：常驻渲染时脱离了路由 matchContext，
	// 且隐藏时全局 useLocation() 会指向别的路由。
	const uuid = domainUUIDFromManagePath(useKeepAlivePath());
	const queryClient = useQueryClient();

	const domainCache = useDomainStore((s) => s.domainCache);
	const domainErrors = useDomainStore((s) => s.domainErrors);
	const myPermissionsErrorMap = useDomainStore((s) => s.myPermissionsErrors);
	const domain = domainCache[uuid];
	const domainError = domainErrors[uuid] ?? "";
	const myPermissionsError = myPermissionsErrorMap[uuid] ?? "";
	const currentUser = useUserStore((s) => s.user);

	const currentRole =
		useDomainStore((s) => s.memberCache[uuid])?.find(
			(member) => member.user_uuid === currentUser?.uuid,
		)?.role_name ?? "";
	const isOwner = !!currentUser && domain?.owner_uuid === currentUser.uuid;
	const canManage =
		isOwner ||
		currentRole === "admin" ||
		hasPermission("domain:manage") ||
		hasDomainPermission(uuid, "domain:manage");
	const canKick =
		isOwner ||
		currentRole === "admin" ||
		hasPermission("domain:kick") ||
		hasDomainPermission(uuid, "domain:kick");
	const canReviewRequests =
		isOwner ||
		currentRole === "admin" ||
		hasPermission("domain:member:review") ||
		hasDomainPermission(uuid, "domain:member:review");
	const canManageRoles =
		isOwner ||
		hasPermission("domain:role:manage") ||
		hasDomainPermission(uuid, "domain:role:manage");
	const canManageRooms =
		hasDomainPermission(uuid, "room:update") ||
		hasDomainPermission(uuid, "room:delete");

	const roles = useDomainRoles(uuid);
	const rooms = useDomainRooms(uuid, domain);
	const join = useJoinRequests(uuid, canReviewRequests);
	const settings = useDomainSettings(uuid, canManage, join);
	const members = useDomainMembers(uuid);

	const [loadedUUID, setLoadedUUID] = useState("");

	// 域切换：加载成员/访客/房间/角色（对应 Solid createEffect）
	// biome-ignore lint/correctness/useExhaustiveDependencies: 按 uuid/loadedUUID 触发一次数据加载；内部 fetch 函数每次渲染新建，加入依赖会造成重复请求
	useEffect(() => {
		if (loadedUUID === uuid) return;
		setLoadedUUID(uuid);
		domainStore.setCurrentDomain(uuid);
		void domainStore.loadMembers(uuid).catch(() => {});
		// 切换域时旧房间属于上一个域：先清空并显式置 loading，
		// 不能依赖 fetchRooms —— 它按闭包里 rooms.length 决定 loading/refreshing。
		// 刷新路径（刷新按钮 / onRefresh / onCreated）仍需保留旧数据，不走这里。
		rooms.resetForDomain();
		void rooms.fetchRooms(1);
		void roles.refresh();
		void domainStore.loadMyPermissions(uuid).catch(() => {});
	}, [uuid, loadedUUID]);

	useEffect(() => {
		if (domain) {
			document.title = t("{{p0}} 管理 | GOSpeak", { p0: domain.name });
		}
	}, [domain]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: 仅在 domain 对象变化时用非空值初始化表单，setter 稳定且不应覆盖用户已输入内容
	useEffect(() => {
		settings.initFromDomain(domain, loadedUUID);
	}, [domain]);

	function retryDomain() {
		domainStore.setCurrentDomain(uuid);
	}

	return (
		<div className="h-full w-full flex-1 overflow-y-auto">
			<ManagePage className="min-h-full w-full">
				<ManageHeader
					icon={<Settings2 size={20} />}
					title={domain?.name || t("域管理")}
					description={domain?.description || t("管理域设置与成员")}
					actions={
						<Link
							to="/domain/$domainUUID"
							params={{ domainUUID: uuid }}
							className="hover:bg-muted inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm px-2 text-sm transition-colors"
						>
							<ArrowLeft size={16} />
							{t("返回")}
						</Link>
					}
				/>

				{myPermissionsError && (
					<AsyncState
						error={myPermissionsError}
						onRetry={() =>
							void domainStore.loadMyPermissions(uuid).catch(() => {})
						}
						retryText={t("重试")}
						compact
						className="border-warning/40 bg-warning/10 mb-1 rounded-sm border"
					/>
				)}

				{domain && (
					<>
						<div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(360px,400px)_minmax(0,1fr)]">
							<ErrorBoundary name="domain-settings" resetKeys={[uuid]}>
								<SettingsPanel
									canManage={canManage}
									domain={domain}
									name={settings.name}
									setName={settings.setName}
									nameError={settings.nameError}
									setNameError={settings.setNameError}
									description={settings.description}
									setDescription={settings.setDescription}
									isPublic={settings.isPublic}
									setIsPublic={settings.setIsPublic}
									requireJoinApproval={join.requireJoinApproval}
									setRequireJoinApproval={(next) =>
										void join.toggleApproval(next)
									}
									iconUrl={settings.iconURL}
									iconUploading={settings.iconUploading}
									iconProgress={settings.iconProgress}
									iconError={settings.iconError}
									onUploadIcon={(file) => void settings.handleIconUpload(file)}
									onRemoveIcon={settings.handleIconRemove}
									saving={settings.saving}
									formError={settings.formError}
									onSave={settings.handleSave}
								/>
							</ErrorBoundary>

							<ErrorBoundary name="domain-members" resetKeys={[uuid]}>
								<MembersPanel
									members={members.members}
									ownerUUID={domain.owner_uuid}
									currentUserUUID={currentUser?.uuid}
									canKick={canKick}
									canChangeRole={canManageRoles}
									kicking={members.kicking}
									loading={members.loading}
									error={members.error}
									roles={roles.roles.map((role) => role.name)}
									onChangeRole={(userUUID, roleName) =>
										void members.changeRole(userUUID, roleName)
									}
									onRefresh={() => void members.refresh()}
									onKick={(userUUID) =>
										members.requestKick(
											members.members.find(
												(member) => member.user_uuid === userUUID,
											) ?? null,
										)
									}
								/>
							</ErrorBoundary>
						</div>

						{canReviewRequests && (
							<ErrorBoundary name="domain-join-requests" resetKeys={[uuid]}>
								<JoinRequestsPanel
									items={join.joinRequests}
									total={join.total}
									counts={join.counts}
									status={join.status}
									keyword={join.keyword}
									page={join.page}
									pageSize={10}
									loading={join.loading}
									error={join.error}
									reviewing={join.reviewingRequestID}
									onStatusChange={(status) => {
										join.setStatus(status);
										void join.fetchJoinRequests(status, join.keyword, 1);
									}}
									onKeywordChange={join.setKeyword}
									onSearch={() =>
										void join.fetchJoinRequests(join.status, join.keyword, 1)
									}
									onPageChange={(page) =>
										void join.fetchJoinRequests(join.status, join.keyword, page)
									}
									onReview={(id, approve) =>
										void join.reviewRequest(id, approve)
									}
								/>
							</ErrorBoundary>
						)}

						{canManageRoles && (
							<ErrorBoundary name="domain-roles" resetKeys={[uuid]}>
								<RolesPanel
									roles={roles.roles}
									assignable={roles.assignableCodes}
									loading={roles.loading}
									saving={roles.saving}
									error={roles.error}
									onCreate={roles.createRole}
									onUpdate={roles.updateRole}
									onDelete={async (name) => roles.requestDelete(name)}
									onRefresh={() => void roles.refresh()}
								/>
							</ErrorBoundary>
						)}

						<ErrorBoundary name="domain-rooms" resetKeys={[uuid]}>
							<RoomsPanel
								rooms={rooms.rooms}
								total={rooms.total}
								page={rooms.page}
								totalPages={rooms.totalPages}
								loading={rooms.loading}
								refreshing={rooms.refreshing}
								error={rooms.error}
								canManageRooms={canManageRooms}
								onPageChange={(page) => void rooms.fetchRooms(page)}
								onRefresh={() => void rooms.fetchRooms(1)}
								onEdit={rooms.setEditingRoom}
								onDelete={rooms.setDeletingRoom}
								onCreate={() => rooms.setCreateRoomOpen(true)}
							/>
						</ErrorBoundary>
						<ErrorBoundary name="domain-room-layout" resetKeys={[uuid]}>
							<RoomLayoutPanel
								domainUUID={uuid}
								layout={rooms.layoutQuery.data}
								isError={rooms.layoutQuery.isError}
								error={rooms.layoutQuery.error}
								onSaved={() =>
									void queryClient.invalidateQueries({
										queryKey: ["room-layout", uuid],
									})
								}
							/>
						</ErrorBoundary>
					</>
				)}

				<AsyncState
					loading={!domain && !domainError}
					loadingText={t("正在加载域")}
					skeleton={
						<div className="flex flex-col gap-4 p-2">
							<Skeleton className="h-7 w-56" />
							<Skeleton className="h-28 w-full rounded-lg" />
							<Skeleton className="h-28 w-full rounded-lg" />
						</div>
					}
					error={
						!domain && domainError
							? t("域加载失败：{{domainError}}", { domainError: domainError })
							: null
					}
					onRetry={retryDomain}
					retryText={t("重试")}
				/>
			</ManagePage>

			<CreateRoomModal
				open={rooms.createRoomOpen}
				domainUUID={uuid}
				onClose={() => rooms.setCreateRoomOpen(false)}
				onCreated={() => void rooms.fetchRooms(1)}
			/>
			{rooms.editingRoom && (
				<EditRoomModal
					open
					room={rooms.editingRoom}
					onClose={() => rooms.setEditingRoom(null)}
					onSaved={() => {
						void rooms.fetchRooms(rooms.page);
					}}
				/>
			)}
			<DomainConfirmModals
				kickTarget={members.kickTarget}
				kickError={members.kickError}
				kicking={members.kicking}
				onCloseKick={members.closeKick}
				onConfirmKick={() => void members.confirmKick()}
				deletingRoom={rooms.deletingRoom}
				deleteError={rooms.deleteError}
				deleting={rooms.deleting}
				onCloseDeleteRoom={() => {
					rooms.setDeletingRoom(null);
					rooms.setDeleteError("");
				}}
				onConfirmDeleteRoom={() => void rooms.confirmDeleteRoom()}
				pendingDeleteRole={roles.pendingDeleteRole}
				roleSaving={roles.saving}
				onCloseDeleteRole={() => roles.setPendingDeleteRole(null)}
				onConfirmDeleteRole={() => void roles.confirmDelete()}
			/>
		</div>
	);
}
