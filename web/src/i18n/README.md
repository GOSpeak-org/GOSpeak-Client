# i18n 模块

运行时翻译用 `i18next + react-i18next`，开发期的翻译资源校验与管理用 [`x18n`](https://github.com/x18n-dev/x18n)（i18n-ally 的精神续作，本身不提供 `t()`）。

## 文件

| 路径 | 职责 |
|------|------|
| `index.ts` | i18next 初始化：内联语言包、语言探测（localStorage → navigator.language）、中文兜底 |
| `locales/zh-CN.json` / `en-US.json` | 翻译资源，默认 namespace（`translation`） |
| `../stores/localeStore.ts` | zustand 语言状态 + `setLocale` / `toggleLocale` / `initLocale`，持久化到 `gospeak-locale` |
| `../components/common/languageSwitcher.tsx` | Header 中的语言下拉菜单，位于主题按钮左侧 |
| `../../x18n.config.json` | x18n 配置：`sourceLocale: en-US`、i18next preset、资源路径 |

## 接入新文本

1. 在两份语言包中写入同一个 key（嵌套用 `.` 分隔）；
2. 组件里 `const { t } = useTranslation();` 后用 `t("a.b")`；
3. 跑 `pnpm i18n:check` 确认无缺失 / 未使用 key。

## 命令

```bash
pnpm i18n:check   # CI 可用的翻译资源校验（缺失 key、占位符、未用 key）
pnpm i18n:ui      # 浏览器里管理翻译资源
```

> 当前是基础骨架：只接入了 Header 切换器与 404 页文本。全站硬编码文本的替换按需逐步推进。
