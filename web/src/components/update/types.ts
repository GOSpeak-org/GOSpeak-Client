/**
 * 统一更新面板的契约。
 *
 * 桌面端（宿主 CheckRelease）、移动端（GitHub Releases 直读）、Web（同左，
 * 前缀 gospeak-web-v）与服务端（/system/update/check）各自取数方式不同，
 * 但都归一成 UpdateCheckResult，组件层不再关心数据来源。
 */

/** 一次更新检查的归一化结果。 */
export interface UpdateCheckResult {
	/** 当前版本（用于展示与比较；不可解析时视为不可比）。 */
	current: string;
	/** 最新正式版版本号；没有发布时为空串。 */
	latest: string;
	/** 最新版本比当前版本新，且两者可比。 */
	available: boolean;
	/** 当前版本是否为可比较的 X.Y.Z[-pre]。 */
	comparable: boolean;
	/** 发布说明（已按字符截断）。 */
	notes: string;
	/** 发布页链接；来源异常时为 null。 */
	url: string | null;
	/** 桌面端：匹配当前平台的安装包文件名。 */
	assetName?: string;
	/** 桌面端：匹配当前平台的安装包下载地址。 */
	assetUrl?: string;
}

/** 一类更新（客户端 / 服务端）的取数与动作适配器。 */
export interface UpdateSource {
	/** 读取当前版本，不发网络请求；失败返回空串。 */
	currentVersion(): Promise<string>;
	/** 检查是否有新版本。 */
	check(current: string): Promise<UpdateCheckResult>;
	/** 订阅下载进度（0..1）。仅提供 install 的源需要实现。 */
	onProgress?(handler: (fraction: number) => void): () => void;
	/**
	 * 下载并落盘安装包，返回保存的文件名。
	 * 仅桌面端提供：存在此方法时，检查到新版本后自动进入下载流程。
	 */
	install?(result: UpdateCheckResult): Promise<string>;
	/** 用系统浏览器打开发布页（桌面端）；不存在时面板渲染普通链接。 */
	openReleasePage?(): Promise<void>;
}
