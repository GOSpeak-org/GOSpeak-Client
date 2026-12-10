# @gospeak/voice — 音频图与远端播放

浏览器端音频能力层，四块：

| 文件 | 职责 |
|---|---|
| `engine` | 应用**唯一** `AudioContext` 的所有权、首次手势解锁、输出设备切换能力探测 |
| `playout` | 远端 track 挂到 provider 音频图、全局×成员×两级静音折算成增益、输入/输出设备同步 |
| `notificationSounds` | 进出房提示音，复用同一棵音频图（音频时钟排期，不用 setTimeout） |
| `devices` | MediaDevices 权限申请与设备枚举：设备列表、热切换、devicechange 检测的唯一入口 |

## 边界

- 依赖只有 `@gospeak/sfu-client`（`SFUClient` / track 类型）与浏览器 `navigator.mediaDevices`。**不得**引 react / zustand / `@gospeak/components` / 任何 store。
- `devices` 不缓存授权结果：只缓存 **成功** 的授权 Promise，失败后调用方可重试。
- 宿主 store 的事实通过 `AudioHandlerDeps` 注入：成员音量/静音（`getMemberAudioState`）、
  用户提示（`notify`）、活跃说话者与本地发言（`onActiveSpeakers` / `onLocalSpeaking`）。
- 发言高亮状态不在这里：它是信令 store 的派生（`web/src/stores/speakingStore.ts`）。

## 易错点

- `AudioContext` 必须在用户手势的同步栈里创建：提前建会一直 `suspended`，且没有任何报错。
- 不要对已附着元素 `setSinkId` / `appendChild`：`webAudioMix` 下那是静音元素，输出设备只走
  provider 的 `setAudioOutputDevice`（`Room.switchActiveDevice`）。
- `cleanupAudioHandler` 不清 master 音量/静音：那是持久化偏好，不是会话状态。
