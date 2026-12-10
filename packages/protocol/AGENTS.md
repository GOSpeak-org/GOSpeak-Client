# @gospeak/protocol — WS / HTTP 契约层

前后端共享的协议定义，**唯一事实源在服务端**：

- `src/generated/`：`go run ./cmd/gen-protocol` 产物（来源 `server/server/internal/protocol`），**勿手改**。
  golden 在 `server/server/internal/genprotocol/testdata/golden`，CI 用
  `node scripts/check-protocol-sync.mjs` 拦漂移，`--fix` 落盘。
- `src/{ws,conversation,announcement}.ts`：手写 DTO，与后端 `service.*DTO` 对齐。

## 约定

- 零依赖、纯类型/常量：不引 react、不引 axios、不读 `window`。
- 消费方按子路径引入（`@gospeak/protocol/generated/events`），事件名与 payload 不手写字符串。
- 新增协议：先改服务端 `internal/protocol` → 更新 golden → 跑 `--fix`，不在前端造协议。
