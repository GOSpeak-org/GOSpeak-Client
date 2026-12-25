# @gospeak/api-client — 浏览器端网络层

所有 HTTP 接口的类型化封装都在这里：`apiClient`(axios 实例 + 统一错误拦截) + 按领域拆分的
typed API（一个文件一个领域：`room` `message` `domain` `auth` …）。**浏览器专用**（读写
`window.location` / `localStorage`），不用于 SSR。

## 依赖方向

- 依赖 `axios` 与 `@gospeak/platform` / `@gospeak/protocol` / `@gospeak/realtime` / `@gospeak/sfu-client`；**不得**引 react / `@gospeak/components` / 宿主能力包（`@gospeak/desktop`、`@gospeak/mobile-capabilities`）。
- 错误提示走端口：宿主调用 `setApiErrorNotifier` 注入（web 在 `main.tsx` 注入 `toastErrorOnce`）。
- 登录态清理的单一入口是 `clearSessionCache`：apiClient 不能依赖 userStore（userStore → auth → apiClient 会成环）。

## 入口

- 领域接口走子路径：`@gospeak/api-client/room`、`/message`、`/domain` …（一个文件一个领域，按路由 chunk 拆分）。
- 跨领域公共面走门面 `@gospeak/api-client`：`apiClient`、`Result`、错误文案、`authTransport`、`sessionCache`。

## 约定

- 新增接口：在对应领域文件加函数，返回值解包为 `Result.data`，不把 `AxiosResponse` 泄漏给调用方。
- 需要自己展示文案的接口用 `skipErrorToast`；后台/轮询用 `silentError`。两者都保留 `__toastShown` 标记语义。
- 错误文案（后端英文 msg → 中文）在 `src/errors/messages.ts` 查表，不要在组件里另写映射。
