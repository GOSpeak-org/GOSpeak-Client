// i18n 在模块顶层按 localStorage/navigator.language 探测语言；诊断日志文本断言
// 基于中文原文，固定为中文避免 jsdom 默认 en-US 让 t() 返回英文译文。
localStorage.setItem("gospeak-locale", "zh-CN");
