import { useRef, useState } from "react";
import { toast } from "@gospeak/components";
import { useQueryClient } from "@tanstack/react-query";
import {
	type Domain,
	type DomainDetail,
	updateDomain,
} from "@gospeak/api-client/domain";
import { useUpload } from "@/hooks/useUpload";
import { domainStore } from "@/stores/domainStore";
import { domainNameSchema, fieldError } from "@/utils/formSchemas";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

export interface DomainFormErrors {
	name?: string;
}

export function validateDomainForm(name: string): DomainFormErrors {
	const errors: DomainFormErrors = {};
	const message = fieldError(domainNameSchema, name);
	if (message) errors.name = message;
	return errors;
}

export interface DomainApprovalState {
	requireJoinApproval: boolean;
	setRequireJoinApproval: (value: boolean) => void;
	toggleApproval: (next: boolean) => Promise<void>;
	approvalSaving: boolean;
}

export function useDomainSettings(
	uuid: string,
	canManage: boolean,
	approval: DomainApprovalState,
) {
	const queryClient = useQueryClient();
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [isPublic, setIsPublic] = useState(false);
	const [nameError, setNameError] = useState("");
	const [formError, setFormError] = useState("");
	const [saving, setSaving] = useState(false);
	const [iconURL, setIconURL] = useState("");
	const [iconError, setIconError] = useState("");
	const syncedIconRef = useRef("");
	const {
		upload: uploadIcon,
		uploading: iconUploading,
		progress: iconProgress,
	} = useUpload("avatars");

	// 仅在 domain 对象变化时用非空值初始化表单，setter 稳定且不应覆盖用户已输入内容。
	function initFromDomain(
		domain: Domain | null | undefined,
		loadedUUID: string,
	) {
		if (!domain || loadedUUID !== domain.uuid) return;
		setName((prev) => prev || domain.name);
		setDescription((prev) => prev || domain.description || "");
		setIsPublic(domain.is_public);
		approval.setRequireJoinApproval(!!domain.require_join_approval);
		const serverIcon = domain.icon_url ?? "";
		if (syncedIconRef.current !== serverIcon) {
			syncedIconRef.current = serverIcon;
			setIconURL(serverIcon);
		}
	}

	async function handleIconUpload(file: File) {
		setIconError("");
		if (file.size > 5 * 1024 * 1024) {
			toast.warning(t("头像文件不能超过 5MB"));
			return;
		}
		if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
			toast.warning(t("仅支持 JPG / PNG / WebP 格式"));
			return;
		}
		try {
			const result = await uploadIcon(file);
			setIconURL(result.public_url);
			toast.success(t("域头像已上传，保存后生效"));
		} catch (err) {
			setIconError(toastActionError(err, t("域头像上传失败")));
		}
	}

	function handleIconRemove() {
		setIconError("");
		setIconURL("");
	}

	async function handleSave(e: React.FormEvent) {
		e.preventDefault();
		if (!canManage) {
			setFormError(t("无管理权限"));
			return;
		}

		const errors = validateDomainForm(name);
		setNameError(errors.name ?? "");
		if (errors.name) {
			setFormError(t("请修正表单错误"));
			return;
		}

		setSaving(true);
		setFormError("");
		try {
			const updated = await updateDomain({
				domain_uuid: uuid,
				name: name.trim(),
				icon_url: iconURL,
				description: description.trim(),
				is_public: isPublic,
			});
			domainStore.updateCachedDomain(updated);
			queryClient.setQueriesData<DomainDetail[]>(
				{ queryKey: ["my-domains-detailed"] },
				(rows) =>
					rows
						? rows.map((row) =>
								row.uuid === updated.uuid ? { ...row, ...updated } : row,
							)
						: rows,
			);
			void queryClient.invalidateQueries({ queryKey: ["my-domains-detailed"] });
			setName(updated.name);
			setDescription(updated.description ?? "");
			setIsPublic(updated.is_public);
			syncedIconRef.current = updated.icon_url ?? "";
			setIconURL(updated.icon_url ?? "");
			toast.success(t("域设置已保存"));
		} catch (err) {
			const message = toastActionError(err, t("保存域设置失败"));
			setFormError(message);
		} finally {
			setSaving(false);
		}
	}

	return {
		name,
		setName,
		description,
		setDescription,
		isPublic,
		setIsPublic,
		nameError,
		setNameError,
		formError,
		saving,
		iconURL,
		iconError,
		iconUploading,
		iconProgress,
		handleIconUpload,
		handleIconRemove,
		handleSave,
		initFromDomain,
	};
}
