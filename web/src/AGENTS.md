# web/src — 前端源码结构

## 目录职责

| 目录 | 职责 |
|------|------|
| `pages/` | TanStack 文件路由：`(app)/` 路由组（index/chat/discover/domain.$domainUUID/profile/manage）、`invite/d/$code`、`settings`、`login`、`register`、`__root` |
| `layouts/` | 应用外壳 `layout.tsx` + `common/`（header/main/sidebar/domainWorkspace） |
| `components/` | 业务组件，按 room / chat / textRoom / domain / discover / manage / modal / form / oauth / profile / dashboard 分组；`common/` 含三层错误边界 |
| `stores/` | zustand：`useXxxStore` hook + `xxxStore` 门面（socket/user/domain/chat/voiceChat/theme/notification/screenShare/…） |
| `hooks/` | React hooks（节选：useConnection（components 访问连接生命周期的门面）、useUpload、useDeepLinkNavigation、useOverlayRelay、useMemberRoster、useTypingReporter、移动端 hooks…）。音频设备枚举在 `@gospeak/voice`，不在这里 |
| ~~`api/`~~ | 已抽成 workspace 包 `@gospeak/api-client`（axios 拦截 + 按领域 typed API），本目录不再放 HTTP 代码 |
| `access/` | 权限判定（单一入口）：`permissions`（全局权限码 / 封禁）、`domainPermissions`（域角色回落全局）、`roomPermissions`（房间管理权，与服务端 RoomHandler 对齐）。只读 `user.permissions` 与 `myRolePermissions`，禁止内置 role→权限码映射表 |
| `socket/` | 只是**装配层**：`transport`（传输单例：适配器 + ack + 连接等待，不依赖 store）、`eventHandlers`（wire 事件消费回调注册表）、`lifecycle`（连接生命周期 + store 驱动 + rejoin 编排）、`socketEvents`（wire 事件 → store/音频）。传输实现（wsClient / ack / events / roomState / tabLock / providerReload / types）在 `@gospeak/realtime` |
| ~~`handler_audio/`~~ | 已抽成 workspace 包 `@gospeak/voice`（`engine` 音频图 / `playout` 远端播放与设备 / `notificationSounds`）；发言高亮在 `stores/speakingStore.ts` |
| ~~`protocol/`~~ | 已抽成 workspace 包 `@gospeak/protocol`（`generated/` 为 gen-protocol 产物，**勿手改**；手写 DTO 在 `conversation`/`announcement`/`ws`） |
| `types/` `utils/` `assets/` | 本地 DTO / 工具（backgroundFailure/connectivity/themeBootstrap/sfuClient…）/ 静态资源；诊断（errorReport/clientLog*/exportLog）在 `@gospeak/diagnostics` |

## 约定

- 页面只做编排：复杂 UI 下沉到同级 `components/`（该目录不参与路由生成）。
- 服务端状态用 react-query；客户端状态用 zustand 双入口；组件用 selector 订阅。
- 异步错误不重抛进边界：UI 反馈走 `@gospeak/api-client` 拦截器（toast 由 `main.tsx` 注入）/ `utils/backgroundFailure.ts`，`@gospeak/diagnostics` 的 `installGlobalErrorHandlers()` 只负责 `window.error` / `unhandledrejection` 上报。
- 分层单向：`pages` → `layouts` → `components` + `stores`/`hooks`/`socket`/`access`；**`components/` 不得 import `pages/`**；**`components/` 不得直接 import `socket/lifecycle`**（连接动作/订阅经 `hooks/useConnection` 门面）；**`stores/` 不得 import `socket/lifecycle`**（连接编排单向依赖 store；store 要发信令只走 `socket/transport`）。keep-alive 页面表属于路由层，放在 `pages/**/-keepAlivePages`（`-` 前缀不进路由生成）。
- 事件名/payload 只从 `@gospeak/realtime/events`（即 `@gospeak/protocol/generated`）取，禁止手写字符串。
- 图标 `lucide-react`、品牌图标 `components/oauth/ProviderIcon.tsx`；样式只用 token 类名。

## 易错点

- **远端 track join 竞态**：`joinRoom` 可能在回调注册前就订阅了远端 track，必须同时用 `getExistingRemoteAudioTracks()` 补齐，否则全局静音/音量对它失效。
- **音频图与输出设备**：`AudioContext` 只有 `@gospeak/voice` 的 `engine` 一处所有权，经 `SFUClientOptions.audioContext` 注入给 provider；远端音频由 provider 的图输出，**不要**把已附着元素 `appendChild` 进 DOM，也**不要**对它 `setSinkId`——那是静音元素，切了等于没切。输出设备只走 `setAudioOutputDevice()`。
- 单标签页 socket 所有权由 `@gospeak/realtime/tabLock` 维护，不要绕过它直接 new 连接。
- 桌面能力判定用 `inDesktop()`；`isDesktop()` 仅限 SDK 内部。
- **权限判定只读服务端下发的 `user.permissions`**：`access/permissions.ts` 禁止内置 role → 权限码映射表。历史上手抄 `model.DefaultRolePermissions` 曾漏掉 `domain:room-layout:manage`，属猴子补丁，已移除。新增权限码只改后端 `permcode` + 默认角色授权即可，前端零改动；登录 / 注册 / 首改密 / profile 响应都带 `permissions`。
- 更多细节：`docs/design/AGENTS-{pages,components,stores,hooks}.md`。
