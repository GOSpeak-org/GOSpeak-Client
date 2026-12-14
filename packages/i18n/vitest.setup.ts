// 语言探测在模块顶层读 localStorage；测试断言基于中文原文，固定为中文，
// 避免 jsdom 默认 en-US 让 t() 返回英文译文。
localStorage.setItem("gospeak-locale", "zh-CN");

// React 19 的 act 环境需显式声明，否则 @testing-library 输出的警告刷屏
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
