# @gospeak/realtime — 信令传输层

WebSocket 传输与 wire 事件解析的**纯实现**：连接生命周期原语（`wsClient`）、ACK 判别（`ack`）、
事件常量与类型（`events` / `types`）、房间状态归并（`roomState`）、单标签页所有权（`tabLock`）、
SFU provider 热切换判定（`providerReload`）。

## 边界（重要）

本包**只做传输**，不认识应用状态：

- 依赖只有 `@gospeak/protocol`（wire 契约）与 `@gospeak/sfu-client/types`（`SignalSocket` / `SFUProvider`）。
- **不得**引 react / zustand / `@gospeak/components` / `@gospeak/api-client` / 任何 store 或 UI。
- 需要外部决定的事情一律走参数注入：端点地址（`refreshEndpoint`）、提示（`showToast`）、
  SFU 预加载（`preloadSfuClient`）、能否重连（`canRejoin`）。

应用侧的接线（store 驱动、音频回调、toast、重连编排）在 `web/src/socket/`（`lifecycle` / `socketEvents`），
那里才是允许认识 store 的地方。

## 浏览器专有

`tabLock` 用 `navigator.locks`（无则退化为 BroadcastChannel 探测），`wsClient` 用 `WebSocket` /
`document.visibilityState`，均非 SSR 安全。
