/**
 * @gospeak/voice 门面。
 *
 * - `engine`：应用唯一 AudioContext 的持有者（手势解锁 / 输出设备能力探测）
 * - `playout`：远端音频播放层（挂图 / 音量折算 / 两级静音 / 输出与输入设备同步）
 * - `notificationSounds`：房间进出的提示音，复用同一棵音频图
 */
export * from "./engine";
export * from "./notificationSounds";
export * from "./playout";
