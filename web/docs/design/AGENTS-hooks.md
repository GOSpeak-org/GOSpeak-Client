# AGENTS.md — hooks

## Structure

`src/hooks/` 现在只放与具体业务解耦的通用 hook，以及 components 访问连接生命周期的门面 `useConnection`：

```
hooks/
├── useAuthParallax.ts    # 登录/注册页鼠标视差（lerp 缓动写 --px/--py，尊重 prefers-reduced-motion）
├── useUpload.ts          # 统一文件上传（presign → PUT 直传 / POST → confirm，含进度与错误态）
├── useMemberRoster.ts / memberRoster.ts  # 成员名册
├── useDeepLinkNavigation.ts / usePendingInvite.ts  # 深链与邀请
├── useTypingReporter.ts  # 正在输入上报
├── useConnection.ts       # components 访问 socket/lifecycle 的门面（connect 转出 + 订阅 hook）
└── useMobile*.ts / useCoarsePointer.ts / useGlobalShortcuts.ts  # 移动端与全局快捷键
```

以上是**通用 hook 节选**，完整清单以 `src/hooks/` 目录为准。

语音会话不在 `hooks/` 里，已收敛到 `components/room/` 的分层结构（见下）：

```
components/room/
├── VoiceSessionProvider.tsx   # 常驻宿主（React Context），装配会话/音频桥/提示音并向下提供 context
├── hooks/
│   ├── useVoiceSession.ts     # 唯一进房编排入口：token query、会话 phase、abort/teardown、UI state
│   ├── useRoomAudioBridge.ts  # SFUClient ↔ handler_audio：麦克风发布、主音量/静音、输出设备
│   └── useRoomSounds.ts       # 进入/离开提示音（由 presence 与会话 phase 驱动）
├── session/
│   ├── providers.ts           # 当前 LiveKit 的 VoiceProviderAdapter（连接目标、串行策略、joinKey；预留扩展位）
│   ├── runVoiceJoin.ts        # 进房执行 + 同 joinKey 并发合并（inFlightJoins）+ VoiceJoinAbortError
│   ├── voiceSessionTypes.ts   # Session / VoicePhase / VoiceProviderAdapter 等领域类型
│   └── voiceSessionUi.ts      # 重连 toast 等 UI 副作用
└── …
```

音频设备枚举（`getAudioDevices` / `enumerateAudioDevices` / 权限申请）已收进 `@gospeak/voice`（`devices`），`audioDeviceStore` / `deviceChangeStore` 从包入口导入；SFU client 的装配（provider 记忆 + chunk 预热 + 在线探测注入）在 `web/src/utils/sfuClient.ts`。

## Current state

`hooks/` 只保留通用 UI/工具 hook；房间媒体能力全部在 `components/room/` 下按 UI / 编排 / provider 适配 / SFU 加载分层。SFU 会话由常驻 `VoiceSessionProvider` 持有，视图组件通过 context 消费——切到文字频道不会卸载会话、不会中断通话。`useVoiceSession.ts` 是锁定的编排入口，provider 专属的连接目标、token 字段等改动应落在 `session/providers.ts`、`session/runVoiceJoin.ts` 或 `packages/sfu-client/*`，不要扩散进编排 hook。

## Key Hooks

### useAuthParallax.ts
登录/注册页鼠标视差，目标点 lerp 缓动后写入 `--px` / `--py`，各层按 `--depth` 取位移；`prefers-reduced-motion` 时直接跳过。

### useUpload.ts
统一上传：按 `category` 走 presign → PUT 直传（S3）或 POST（Local）→ confirm，返回 `public_url` / `object_key`，并暴露 `uploading` / `progress` / `error`。

Local 模式的中转上传**必须用原生 `fetch`**（见 `api/storage.ts#uploadFile`）：axios 实例默认 `Content-Type: application/json` 会把 `FormData` 序列化成 JSON，而手动设置 `multipart/form-data` 又会缺少 `boundary` 导致服务端 `c.FormFile` 解析失败；交给浏览器生成 `boundary` 才正确。

### 语音会话分层职责
- `useVoiceSession`：`useQuery` 拉 join token、维护会话阶段与 teardown，调用 `runVoiceJoin` 完成进房。
- `providers.ts` / `runVoiceJoin.ts`：provider 适配与并发进房合并，隔离 provider 差异。
- `utils/sfuClient.ts`：动态加载 SFU client（连接信息解析在 `session/providers.ts`）。
- `useRoomAudioBridge` / `useRoomSounds`：把会话接到音频处理与提示音，属于编排层，不进入 SFU 抽象层。

## Audio Pipeline

```
handler_audio/engine ── AudioContext（应用唯一，首次手势创建并解锁）
      │
      ├─→ SFUClientOptions.audioContext → LiveKit Room(webAudioMix)
      │        └─ 每个远端 track：source → Gain → destination
      ├─→ notificationSounds（提示音，音频时钟排期）
      └─→ 设置页麦克风测试
```

**音频图所有权单点。** `engine.getAudioContext()` 是应用唯一的 `AudioContext`；`installAudioUnlock()` 在 `main.tsx` 启动时装一次性手势监听，首次真实交互（指针/键盘）即建图并 `resume()`——浏览器只允许在手势的同步栈里让 context 进入 running，否则远端音频与提示音整场静音且无报错。三个 `AudioContext`（播放、提示音、麦克风测试）已收敛为一个；本地发言检测原本自建的第四个（`sfu-client/speaking-meter`）从未被生产代码引用，已随本次改造删除，发言状态改由 LiveKit 的 `ActiveSpeakersChanged` 提供。

`handler_audio/index` 只做三件事：把远端 track 挂到 provider 的图上、把「全局音量 × 成员音量 × 两级静音」折算成 0–1 增益、把输出设备切换交给 provider。它**不 import 任何 socket store**——活跃说话者与本地发言状态由 `useVoiceSession` 通过 `AudioHandlerDeps` 注入，模块环 `socketStore → socketEvents → handler_audio → socketStore` 已拆除。

**输出设备只走 `setAudioOutputDevice()`。** 开了 `webAudioMix` 时 LiveKit 会把已附着元素刻意静音（`element.volume = 0; element.muted = true`），音频由 `AudioContext.destination` 输出；对那个元素 `setSinkId` 切的是一个不出声的元素，等于没切。真实切换在 `Room.switchActiveDevice("audiooutput", …)` 里，它会同时处理 `AudioContext.setSinkId()` 与元素上的回声消除路由。

**已附着元素不进 DOM。** `track.attach()` 只负责建出 `srcObject` 供 WebAudio 取流，不需要 `appendChild`；`cleanupAudioHandler()` 也**不重置** `masterVolume` / `masterMuted`——那是用户的持久化偏好，清掉后只能靠 React effect 重新下发，任何一次时序颠倒都会让音量和静音静默回到默认值。

进入/离开提示音由 `useRoomSounds` 集中在房间编排层处理：他人进出由信令 presence 驱动，自己进入由媒体会话 `media_ready/ready` 驱动，SFUClient 只负责媒体会话生命周期。

### 多端适配矩阵

同一套代码产出 web / desktop / mobile 三个目标，音频图的**平台无关部分**只有一条路径，差异全部收敛在能力探测与原生宿主里：

| 目标 | WebView 引擎 | 音频图 | 输出设备切换 | 音频会话 |
|---|---|---|---|---|
| Web · Chrome/Edge | Chromium | 注入的应用 `AudioContext` | `AudioContext.setSinkId` ✅ | 系统默认 |
| Web · Firefox | Gecko | 同上 | ❌ 无 `setSinkId`，字段禁用 | 系统默认 |
| Web · Safari | WebKit | 同上 | 运行时探测 | 系统默认 |
| Desktop · macOS | WKWebView | 同上 | 运行时探测 | 系统默认 |
| Desktop · Windows | WebView2 | 同上 | ✅ | 系统默认 |
| Desktop · Linux | WebKitGTK | 同上 | 运行时探测 | 系统默认 |
| Mobile · iOS | WKWebView | 同上 | 隐藏——原生 `AVAudioSession` 独占 | `playAndRecord` + `defaultToSpeaker` + `allowBluetooth` |
| Mobile · Android | WebView | 同上 | 隐藏——原生 `AudioManager` 独占 | `MODE_IN_COMMUNICATION` + 打开外放 |

平台无关的四条硬规则：

1. **唯一 `AudioContext`，首次手势建图。** `installAudioUnlock()` 挂在 `window` 捕获阶段，且**只有真的进入 `running` 才摘监听**——被自动播放策略拒绝时（iOS 首次进房常见）下一次手势必须再试，否则整场静音且没有可查的报错。
2. **播放优先 provider 的音频图，媒体元素是回落。** 只有 `attach()` 出来的元素**未被静音**（即没有音频图）时才 `appendChild` 进文档：游离的 `<audio>` 在 iOS Safari 上不发声，而那是 provider 建不出音频图时的唯一出口。摘除时由 `detachTrack()` 一并清 DOM。
3. **输出设备只在能力探测通过时下发。** `supportsAudioOutputSwitch()` 探测 `AudioContext.prototype.setSinkId`，与 LiveKit `switchActiveDevice` 的内部门禁同源；不支持时字段禁用、`pushOutputDevice()` 直接 no-op，绝不把「点了必然失败」的开关给用户。移动端整个字段隐藏——浏览器设备列表在 WebView 里不可信，路由由原生插件独占。
4. **原生会话激活后重新解锁。** `AVAudioSession` 切到 `playAndRecord`、`AudioManager` 切到 `MODE_IN_COMMUNICATION` 都会中断 WebAudio 音频图，`useMobileSessionBridge` 在 `audioSession.activate()` 之后再 `resumeAudio()` 一次，否则回到前台后整场静音。

## Evolution direction

- 页面 / 视图层统一依赖 `@gospeak/sfu-client`（`SFUClient` / `createSFUClient`），不直接引用 LiveKit 等 provider 专属类型；当前后端仅支持 LiveKit，不要扩展成多 provider 叙事。
- hook 层负责把房间页状态、`socketStore`、`handler_audio` 与 SFU client 实例装配起来；编排逻辑锁定在 `useVoiceSession`，适配逻辑下沉到 `session/` 与 `services/`。
- 远端音轨、活跃说话者、麦克风控制等输出统一为 provider-agnostic 结构；当前只有 LiveKit 一个实现，若未来放开第二后端，再在 `session/providers.ts` 加 adapter、`services/loadSfuClient.ts` 加 preloader，且不改编排 hook。
