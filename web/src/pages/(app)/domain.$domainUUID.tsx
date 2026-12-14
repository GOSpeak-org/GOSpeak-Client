import { createFileRoute } from "@tanstack/react-router";
import { domainStore } from "@/stores/domainStore";
import { denyAccess } from "@/utils/accessDenied";
import { t } from "@gospeak/i18n";

/**
 * 域 UUID 只接受服务端确实会下发的两种形态：
 * - cuid2：服务端 model.Domain 生成（默认 24 位，小写字母开头）；
 * - 旧数据的标准 UUID：迁移前的历史链接仍可能带这种格式。
 * 路由参数直接来自地址栏，不校验就交给 activateDomain，会让任意字符串
 * 触达成员列表 / 我的权限两个请求。
 */
const UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CUID2_RE = /^[a-z][a-z0-9]{7,31}$/;

function isValidDomainUUID(value: string): boolean {
	return UUID_RE.test(value) || CUID2_RE.test(value);
}

/**
 * 域路由仅承担"激活当前域"的职责。
 *
 * 域名/描述/邀请/管理/离开/删除这些内容曾渲染在本页，但布局在域路由下会隐藏
 * children（桌面 display:none、移动端不渲染），那些操作等于没有入口。
 * 现在统一由 `components/domain/DomainMenu.tsx` 挂在房间列表头部，
 * 桌面与移动共用一份，本页不再输出任何 UI。
 */
export const Route = createFileRoute("/(app)/domain/$domainUUID")({
	beforeLoad: ({ params }) => {
		// 非法参数直接提示并回发现页，不调用 activateDomain（它会立即触发两个请求）。
		if (!isValidDomainUUID(params.domainUUID)) {
			denyAccess(t("域地址无效，已返回发现页"));
		}
		domainStore.activateDomain(params.domainUUID);
	},
	component: () => null,
	staticData: { title: t("语音域") },
});
