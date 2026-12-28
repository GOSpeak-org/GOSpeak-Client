import { useQueryClient } from "@tanstack/react-query";
import { updateProfile } from "@gospeak/api-client/user";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { socketStore } from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";

export interface ProfilePayload {
	display_name: string;
	avatar: string;
}

/**
 * 保存当前用户资料的唯一入口。
 * 昵称/头像由 userStore 持有，但信令房间成员快照、域成员名单与 user-info 查询
 * 各自持有一份副本；写入后统一刷新，避免各视图展示旧资料。
 */
export function useSaveProfile() {
	const queryClient = useQueryClient();
	return async (data: ProfilePayload) => {
		await updateProfile(data);
		await useUserStore.getState().fetchProfile();
		const user = useUserStore.getState().user;
		if (user) {
			void queryClient.invalidateQueries({
				queryKey: ["user-info", user.name],
			});
		}
		socketStore.listRooms();
		const { memberCache } = useDomainStore.getState();
		for (const domainUUID of Object.keys(memberCache)) {
			if (memberCache[domainUUID] === undefined) continue;
			void domainStore.loadMembers(domainUUID).catch(() => {});
		}
	};
}
