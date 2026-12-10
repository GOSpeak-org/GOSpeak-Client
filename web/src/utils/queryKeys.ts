/**
 * 管理后台 react-query 缓存 key 的单一定义处。
 *
 * 这些 key 的约束不是字面量本身，而是「读写两侧必须对齐」：页面用完整 key
 * （如 `["manage-users", page, keyword]`）取数，写操作却要用前缀命中整片缓存做
 * 快照 / 乐观更新 / 对账；禁言数据还被用户页与禁言页各自缓存一份，写操作要同时
 * 命中两者。任何一侧漏改都只在运行时静默失效（界面不刷新、回滚不生效），编译器
 * 不会报错。集中成工厂后 key 的形状只在这里定义，读写两侧引用同一份定义，不会再
 * 靠人工对齐漂移。
 */

// 前缀 key 单独抽出：完整 key 由前缀派生，避免手写重复字面量。
const manageUsersKey = ["manage-users"] as const;
const manageMutesKey = ["manage-mutes"] as const;
const managePermissionsKey = ["manage-permissions"] as const;

export const queryKeys = {
	/** 用户列表。all() 命中该前缀下全部分页/关键字缓存，list() 是某一页的完整 key。 */
	manageUsers: {
		all: () => manageUsersKey,
		list: (page: number, pageSize: number, keyword: string) =>
			[...manageUsersKey, page, pageSize, keyword] as const,
	},
	/**
	 * 禁言列表。用户页缓存 `["manage-mutes", …]`（本 key），禁言页缓存
	 * `["manage-mutes-page"]`；两个页面的写操作都要对两处一起对账。
	 */
	manageMutes: {
		all: () => manageMutesKey,
		list: (canManage: boolean) => [...manageMutesKey, canManage] as const,
	},
	/** 权限字典。平台角色与域内角色两个页签共用同一份缓存。 */
	managePermissions: () => managePermissionsKey,
} as const;
