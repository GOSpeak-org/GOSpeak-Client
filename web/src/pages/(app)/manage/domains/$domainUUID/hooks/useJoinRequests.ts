import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@gospeak/components";
import type { JoinRequestStatusFilter } from "@/components/manage/domain/JoinRequestTable";
import {
	type JoinRequestListItem,
	listJoinRequests,
	reviewJoinRequest,
	setJoinApproval,
} from "@gospeak/api-client/inviteJoin";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

export function useJoinRequests(uuid: string, canReviewRequests: boolean) {
	const [joinRequests, setJoinRequests] = useState<JoinRequestListItem[]>([]);
	const [total, setTotal] = useState(0);
	const [counts, setCounts] = useState<Record<string, number>>({
		pending: 0,
		approved: 0,
		rejected: 0,
	});
	const [status, setStatus] = useState<JoinRequestStatusFilter>("pending");
	const [keyword, setKeyword] = useState("");
	const [page, setPage] = useState(1);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [reviewingRequestID, setReviewingRequestID] = useState(0);
	const [requireJoinApproval, setRequireJoinApproval] = useState(false);
	const [approvalSaving, setApprovalSaving] = useState(false);

	const fetchJoinRequests = useCallback(
		async (
			nextStatus: JoinRequestStatusFilter,
			nextKeyword: string,
			nextPage: number,
		) => {
			if (!canReviewRequests) return;
			setLoading(true);
			setError("");
			try {
				const result = await listJoinRequests({
					domain_uuid: uuid,
					status: nextStatus,
					keyword: nextKeyword,
					page: nextPage,
					page_size: 10,
				});
				setJoinRequests(result.items);
				setTotal(result.total);
				setCounts(result.counts);
				setPage(nextPage);
			} catch (err) {
				setError(toastActionError(err, t("加入申请加载失败")));
			} finally {
				setLoading(false);
			}
		},
		[canReviewRequests, uuid],
	);

	// 域角色用户的审核权限来自 loadMyPermissions，可能晚于本页挂载到达；
	// 权限到达后补拉一次，按 uuid 去重避免重复请求。
	const joinRequestsLoadedRef = useRef("");
	useEffect(() => {
		if (!canReviewRequests || joinRequestsLoadedRef.current === uuid) return;
		joinRequestsLoadedRef.current = uuid;
		void fetchJoinRequests("pending", "", 1);
	}, [uuid, canReviewRequests, fetchJoinRequests]);

	async function reviewRequest(requestID: number, approve: boolean) {
		setReviewingRequestID(requestID);
		try {
			await reviewJoinRequest(uuid, requestID, approve);
			toast.success(approve ? t("已通过加入申请") : t("已拒绝加入申请"));
			await fetchJoinRequests(status, keyword, page);
			if (approve) {
				await domainStore.loadMembers(uuid).catch(() => {});
			}
		} catch (err) {
			toastActionError(err, t("审核失败，请稍后重试"));
		} finally {
			setReviewingRequestID(0);
		}
	}

	async function toggleApproval(next: boolean) {
		setApprovalSaving(true);
		try {
			const result = await setJoinApproval(uuid, next);
			setRequireJoinApproval(result.require_join_approval);
			const cached = useDomainStore.getState().domainCache[uuid];
			if (cached) {
				domainStore.updateCachedDomain({
					...cached,
					require_join_approval: result.require_join_approval,
				});
			}
			toast.success(
				result.require_join_approval
					? t("已开启加入审核")
					: t("已关闭加入审核"),
			);
		} catch (err) {
			toastActionError(err, t("切换加入审核失败"));
		} finally {
			setApprovalSaving(false);
		}
	}

	return {
		joinRequests,
		total,
		counts,
		status,
		setStatus,
		keyword,
		setKeyword,
		page,
		loading,
		error,
		reviewingRequestID,
		requireJoinApproval,
		setRequireJoinApproval,
		approvalSaving,
		fetchJoinRequests,
		reviewRequest,
		toggleApproval,
	};
}
