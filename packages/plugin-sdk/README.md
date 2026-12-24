# @gospeak/plugin-sdk

GOSpeak 插件 JS SDK。插件作者只需调用 `createPlugin()`，无需接触 gRPC、proto、端口或凭据文件。

SDK 面向由宿主直接执行的插件进程：插件在 `metadata.yaml` 声明 `runtime` 与 `command`（`command[0]` 必须等于 `runtime`），宿主按统一默认路径 `/opt/gospeak/runtimes/node/bin/node`（或部署层 `runtimes.yaml` 覆盖）解析解释器并注入 `GOSPEAK_PLUGIN_CREDENTIAL`；插件不自带解释器，也不依赖宿主 PATH。

## 用法

```js
import { createPlugin } from "@gospeak/plugin-sdk"

const plugin = await createPlugin({
	pluginId: "com.example.audit",
	name: "内容审核插件",
	version: "1.0.0",
	hookTypes: ["message.created"],
	onEvent(event, payload) {
		plugin.reportError("not implemented")
	},
})

console.log(await plugin.config.get()) // 返回 Record<string, unknown>
await plugin.kv.save("key", { value: 1 }, "reason") // 返回 void
console.log(await plugin.kv.load("key")) // 返回 T | undefined，未找到时为 undefined
```

宿主进程通过 `GOSPEAK_PLUGIN_CREDENTIAL` 注入一次性凭据文件（内容 `127.0.0.1:<port>`）。
SDK 读取该文件并建立本地回环 gRPC channel。

## proto 单一事实源

`proto/plugin.proto` 是生成物，不在本仓版本化。`pnpm copy:proto` 只从服务端检出的 `server/plugin/proto/plugin.proto` 复制：
优先取 `GOSPEAK_SERVER_PROTO` 显式指定的路径，否则取同级 `../server` 检出。
运行 `build` / `test` 前必须先有 server 检出或设置 `GOSPEAK_SERVER_PROTO`；两者都不存在时脚本报错退出，不会退回仓内快照。请勿手写修改副本。
