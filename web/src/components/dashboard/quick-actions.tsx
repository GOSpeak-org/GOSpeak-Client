import { toast } from "@gospeak/components";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, CirclePlus, Radio } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { cardHeaderClass } from "@/layouts/common/cardHeaderClass";
import { socketStore } from "@/stores/socketStore";
import { t } from "@gospeak/i18n";

// 建房弹窗只在点「快速建域」后加载（表单校验库不跟着首屏解析）。
const CreateRoomModal = lazy(
	() => import("@/components/modal/createRoomModal"),
);

export default function QuickActions() {
	const navigate = useNavigate();
	const [createRoomOpen, setCreateRoomOpen] = useState(false);
	const [createRoomDomain, setCreateRoomDomain] = useState("");

	const handleCreateRoom = () => {
		const domainUUID = socketStore.currentDomainUUID();
		if (!domainUUID) {
			toast.warning(t("请先选择域"));
			return;
		}
		setCreateRoomDomain(domainUUID);
		setCreateRoomOpen(true);
	};

	const handleJoinRandom = () => {
		const domainUUID = socketStore.currentDomainUUID();
		if (!domainUUID) {
			toast.warning(t("请先选择域"));
			return;
		}
		const rooms = socketStore
			.rooms()
			.filter(
				(room) =>
					room.count < room.limit && (room.domain_uuid || "") === domainUUID,
			);
		if (rooms.length === 0) {
			toast.warning(t("当前域没有可加入的房间"));
			return;
		}
		const target = [...rooms].sort((a, b) => b.count - a.count)[0];
		socketStore.selectRoom(target);
		const targetDomainUUID = target.domain_uuid;
		if (targetDomainUUID)
			navigate({
				to: "/domain/$domainUUID",
				params: { domainUUID: targetDomainUUID },
			});
		else navigate({ to: "/discover" });
	};

	const cardClass = `bg-card hover:bg-muted flex min-w-0 h-18 cursor-pointer items-center justify-between gap-3 overflow-hidden rounded-lg border-0 px-4 text-left transition-colors`;

	return (
		<>
			<section className="flex h-full min-h-0 flex-col overflow-hidden">
				<div className={`${cardHeaderClass} px-3`} title={t("常用操作")}>
					<h2>{t("快捷入口")}</h2>
				</div>
				<div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
					<div className="grid min-w-0 gap-2">
						<button
							type="button"
							className={cardClass}
							onClick={handleCreateRoom}
						>
							<div className="min-w-0 flex-1">
								<div className="truncate font-medium">{t("快速创建房间")}</div>
								<div className="text-muted-foreground mt-1 truncate text-xs">
									{t("填写配置后创建新房间")}
								</div>
							</div>
							<CirclePlus size={20} className="shrink-0" />
						</button>
						<button
							type="button"
							className={cardClass}
							onClick={handleJoinRandom}
						>
							<div className="min-w-0 flex-1">
								<div className="truncate font-medium">{t("随机加入房间")}</div>
								<div className="text-muted-foreground mt-1 truncate text-xs">
									{t("优先选择当前最活跃房间")}
								</div>
							</div>
							<Radio size={20} className="shrink-0" />
						</button>
						<button
							type="button"
							className={cardClass}
							onClick={() => {
								const uuid = socketStore.currentDomainUUID();
								if (uuid)
									navigate({
										to: "/domain/$domainUUID",
										params: { domainUUID: uuid },
									});
								else navigate({ to: "/discover" });
							}}
						>
							<div className="min-w-0 flex-1">
								<div className="truncate font-medium">{t("前往域")}</div>
								<div className="text-muted-foreground mt-1 truncate text-xs">
									{t("查看全部房间与在线成员")}
								</div>
							</div>
							<ArrowRight size={20} className="shrink-0" />
						</button>
					</div>
				</div>
			</section>
			{createRoomOpen && (
				<Suspense fallback={null}>
					<CreateRoomModal
						open
						domainUUID={createRoomDomain}
						onClose={() => setCreateRoomOpen(false)}
					/>
				</Suspense>
			)}
		</>
	);
}
