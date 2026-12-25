/**
 * 常规 JSON API 请求的默认超时（毫秒）。
 *
 * 原值 50s 过长：服务端卡住或网络半开时，请求会挂近一分钟，拖住 loading 状态与
 * 重试。20s 足够覆盖常规接口（最慢的更新检查在服务端上游 GitHub 侧限 10s）；
 * 文件上传走独立的 fetch（见 storage.ts），不受此值影响；确需更久的调用单独传 timeout。
 */
export const DEFAULT_REQUEST_TIMEOUT_MS = 20_000;

/** 静默续期（refresh_token）的超时：比默认更短，避免 401 恢复路径长时间卡住。 */
export const SESSION_REFRESH_TIMEOUT_MS = 15_000;
