# @gospeak/i18n — 全站国际化

运行时翻译用 `i18next + react-i18next`，开发期的翻译资源校验与管理用 [`x18n`](https://github.com/x18n-dev/x18n)（i18n-ally 的精神续作，本身不提供 `t()`）。本包是全站 i18n 的唯一归属：初始化、语言包、语言状态都在这里，web 只保留语言切换器 UI。

## 结构

| 路径 | 职责 |
|------|------|
| `src/index.ts` | 包门面：统一导出 `t`、`i18n`、`useTranslation`、`Locale`、`useLocaleStore` 等 |
| `src/i18n.ts` | i18next 初始化：内联语言包、语言探测（localStorage → navigator.language）、中文兜底 |
| `src/localeStore.ts` | zustand 语言状态 + `setLocale` / `toggleLocale` / `initLocale`，持久化到 `gospeak-locale` |
| `src/locales/zh-CN.json` / `en-US.json` | 翻译资源真源，默认 namespace（`translation`） |
| `src/zh-cn-overrides.json` | 运行时中文包：只含值≠key 的条目（其余中文由缺失回退直接显示 key，省掉整份 zh-CN 打包） |
| `../../web/x18n.config.json` | x18n 配置：`sourceLocale: zh-CN`、i18next preset、资源路径指向本包 locales |

## 接入新文本

1. 在两份语言包中写入同一个 key（中文原文即 key，`keySeparator: false`）；
2. 非 React 作用域（模块顶层常量、路由 head()）`import { t } from "@gospeak/i18n"`；React 组件内 `const { t } = useTranslation()`；
3. 跑 `pnpm --filter @gospeak/web i18n:check` 确认无缺失 / 未用 key。

## 约定

- 全站大量文本用全局 `t()`（非 hook，不订阅语言变化）：`main.tsx` 以语言为 key 强制重挂载整棵组件树，切换后才能生效。
- `languageSwitcher.tsx`（Header 的语言下拉菜单）是 web 的 UI 组件，不进本包。
- 新增 locale：`SUPPORTED_LOCALES`、`locales/<locale>.json`、语言切换器选项三处同步。
- 中文文案值≠key 时须同步写入 `zh-cn-overrides.json`（`zh-cn-overrides.test.ts` 会对比 `zh-CN.json` 拦住漂移）；值＝key 的普通中文条目只写 `zh-CN.json` 即可。

## 命令

```bash
pnpm --filter @gospeak/i18n test      # 包内单测
pnpm --filter @gospeak/web i18n:check # 翻译资源校验（缺失 key、占位符、未用 key）
pnpm --filter @gospeak/web i18n:ui    # 浏览器里管理翻译资源
```
