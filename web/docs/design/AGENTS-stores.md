# AGENTS.md — stores

## Architecture

全局状态使用 **zustand** 模块级单例，无需 Provider。每个 store 采用**双形态**：

- `useXxxStore`：zustand 的 React hook，组件内用 selector 订阅（`useXxxStore((s) => s.xxx)`），只订阅需要的字段，避免整对象订阅引发无关重渲染。
- `xxxStore`：命令式门面，供非 React 上下文（路由 `beforeLoad`、拦截器、WebSocket 回调、工具函数）调用，内部统一走 `useXxxStore.getState()`。门面里的状态读取用函数形式（`xxx: () => ...`），保证每次拿到最新 state；action 直接绑定 `useXxxStore.getState().xxx`。

示例简化自 `src/stores/userStore.ts`：

```ts
import { create } from "zustand";

interface UserState {
  user: UserInfo | null;
  login: (u: UserInfo) => void;
  clearAuth: () => void;
}

// 形态一：React 组件内订阅
export const useUserStore = create<UserState>((set, get) => ({
  user: readCachedUser(),
  login: (u) => {
    localStorage.setItem(STORAGE_USER, JSON.stringify(u)); // 持久化手写，不用 zustand 中间件
    set({ user: u });
  },
  clearAuth: () => {
    localStorage.removeItem(STORAGE_USER);
    set({ user: null });
  },
}));

// 形态二：非 React 侧命令式门面
export const userStore = {
  /** 非 React 侧读取（路由守卫、拦截器等）；组件内请用 useUserStore */
  user: () => useUserStore.getState().user,
  isLoggedIn: () => !!useUserStore.getState().user,
  login: useUserStore.getState().login,
  clearAuth: useUserStore.getState().clearAuth,
};

export default userStore;
```

约定：

- 组件内一律 selector 订阅；禁止在组件里用 `getState()` 读状态后再指望自动刷新。
- 跨模块的非响应式读取一律经 `xxxStore` 门面或 `useXxxStore.getState()`，不要另建一套缓存。
- 纯本地 UI 状态的 store（如 `textRoomUiStore`、`workspaceUiStore`、`themeStore`）通常只暴露 `useXxxStore` hook，不必再包门面；需要跨模块命令式访问的 store 才提供双形态。

## Stores

实际文件（配套 `*.test.ts` / `*.spec.ts` 就近放置）：

| 文件 | 职责 |
|------|------|
| `socketStore.ts` | 实时信令状态与命令：导出 `useSocketStore` + 状态写入器 + `socketStore` 门面 + 领域类型；连接编排在 `src/socket/lifecycle.ts` |
| `userStore.ts` | 当前用户与会话（登录态、profile、`ensureSession` 过期驱动的懒续期） |
| `themeStore.ts` | 主题切换（深色/浅色） |
| `audioDeviceStore.ts` | 音频输入/输出设备列表与选择 |
| `voiceChatStore.ts` | 本地语音状态（静音、音量），导出 `useVoiceChatStore` / `useVoiceChatActions` |
| `textRoomStore.ts` | 文字房组装层：把 `textRoomSend/Events/History` 的 action 挂到中立状态容器，保留门面出口与 `message:created` 注册 |
| `textRoomState.ts` | 文字房中立状态容器：完整 `TextRoomState`（数据 + action 类型）、`getState` / `isStale` / 代次源注入；不 import 任何业务模块，打破 `store ↔ send/effects/history` 环 |
| `directMessageStore.ts` | 私聊：会话列表、当前会话、私聊消息与分页游标；`loadConversations` 带请求序号并发保护与失败吞错；**内聚发送状态机**（`createSendMachine()`，切会话 `bumpGeneration` 作废在途 nonce） |
| `unreadStore.ts` | 文字频道未读计数（key = room_uuid），localStorage 持久化 + `hydrate` 供服务端游标覆盖 |
| `messageSendMachine.ts` | 纯发送状态机（`createSendMachine()`）：nonce → pending/sent/failed，`bumpGeneration` 作废旧 nonce；不含任何 IO |
| `domainStore.ts` | 域数据与当前选中域 |
| `textRoomUiStore.ts` | 文字房间 UI 状态 |
| `workspaceUiStore.ts` | 工作区舞台（语音/文字）UI 状态 |
| `backgroundStore.ts` / `deviceChangeStore.ts` | 背景与设备变更 |
| `domainLayoutStore.ts` / `screenShareStore.ts` / `screenShareSettingsStore.ts` | 域布局与屏幕共享 |
| `typingStore.ts` | 正在输入状态 |

以上为主要 store，完整清单以 `src/stores/` 目录为准。

### socketStore.ts
实时信令**状态 + 命令**（不是所有逻辑的容器）。对外导出 `useSocketStore` 单例 hook、状态写入器（`setRooms` / `setCurrentRoom` / … 供 wire 层写入）、`socketStore` 命令式门面（`connected()`、`joinRoom()`、`selectRoom()` 等）与类型，调用方默认继续从 `@/stores/socketStore` 导入。

它只依赖 `src/socket/` 里两个无状态模块，**不 import 连接编排**：

- `socket/transport.ts`：传输单例（WS 适配器 + `signalEmit` / `waitForConnected` / `onConnected`），不依赖任何 store
- `socket/eventHandlers.ts`：私聊 / 文字房消息 / 公告的消费回调注册表（各业务 store 在这里登记）

连接生命周期、单标签页所有权与 rejoin 编排在 `src/socket/lifecycle.ts`，它单向依赖本 store；`stores/` 不允许反向 import 它。其余 `src/socket/` 模块：`socketEvents.ts`（wire 事件 → store/音频）、`roomState.ts`（房间/成员纯状态变换）、`providerReload.ts`（SFU 热切换刷新）；传输实现（wsClient / ack / events / tabLock / types）在 `@gospeak/realtime`。

私聊与文字房事件通过各业务 store 自己注册的回调消费，避免 store 模块互相 import 形成环依赖：`directMessageStore` 注册 `setPrivateNewHandler`，`textRoomStore` 注册 `setMessageCreatedHandler`。注意这两个 setter 是**简单赋值覆盖**（不是多播），因此每种 handler 全仓只能有一个注册点。
