# @gospeak/diagnostics — 客户端诊断基础层

错误归一与上报、客户端日志（IndexedDB 环形缓冲 + 内存）、桌面宿主日志桥、
前端致命错误判定与日志导出。纯浏览器/WebView 运行时设施，不读应用状态、store 或路由。

## 边界与入口

- 根入口 `@gospeak/diagnostics`：errorReport / clientLog / clientLogDesktop / clientLogFatal，只依赖 `@gospeak/i18n`，不静态引入 `@gospeak/desktop`。
- `@gospeak/diagnostics/export`：日志导出，读取宿主日志与服务器地址并触发下载；构建版本由调用方注入 `exportLogFile(version)`，包内不认识 `__APP_VERSION__`。
- `@gospeak/diagnostics/idb`：共享 IndexedDB 原语（`withIndexedDB` 等），clientLog 与 web 的 backgroundDb / idb-cache 共用。

## 约定

- 不把业务缓存（chatCache / backgroundStore）、更新检查（clientUpdate / version）或 store 拉进来。
- 日志与致命错误文案走 `@gospeak/i18n` 的 `t()`；新增 key 同步到 `packages/i18n/src/locales`。
- 采集/上报是进程级单例，`installClientLog` / `installFatalWatcher` / `installGlobalErrorHandlers` 返回卸载函数。

## 命令

```bash
pnpm --filter @gospeak/diagnostics test
pnpm --filter @gospeak/diagnostics typecheck
```
