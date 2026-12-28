package main

// 原生 ui 窗口的自绘标题栏：与 Web 主窗口一致，隐藏系统标题栏，仅保留系统窗口
// 控件叠在视图上方，标题栏本身由视图绘制并可拖拽窗口。

import (
	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

// nativeTitleBarHeight 是原生 ui 窗口自绘标题栏的高度，与 MyGo 在 Windows 上
// 的标题栏高度（32 DIP）一致，保证各平台给标题栏留出同样的空间。
const nativeTitleBarHeight = 32

// nativeTitleBarView 绘制隐藏标题栏窗口的标题栏。整条栏是 DragWindow 拖拽区，
// 左右内边距避开 c.TitleBar() 报告的系统窗口控件：macOS 红绿灯在左，
// Windows / Linux 按钮在右。
func nativeTitleBarView(c *ui.Context, title string) ui.Element {
	t := c.Theme()
	bar := c.TitleBar()
	return ui.Row(c).
		Height(max(bar.Height, nativeTitleBarHeight)).
		Padding(0, bar.Right+12, 0, bar.Left+12).
		AlignItems(ui.Center).
		BorderWidth(0, 0, 1, 0).
		BorderColor(t.Border).
		DragWindow().
		Children(func() {
			ui.Text(c, title).FontSize(12).FontWeight(600).TextColor(t.TextMuted)
		})
}

// syncNativeWindowButtons 让原生 ui 窗口的系统按钮明暗跟随应用主题，并在换肤后
// 重绘这些窗口。按钮配色只在 Windows 生效，其余平台无副作用。
func syncNativeWindowButtons() {
	source := mygo.ThemeLight
	if nativeTheme().Dark {
		source = mygo.ThemeDark
	}

	closeDlg.mu.Lock()
	dialog := closeDlg.win
	closeDlg.mu.Unlock()
	if dialog != nil {
		dialog.SetWindowButtonsTheme(source)
		dialog.Invalidate()
	}

	crashWinMu.Lock()
	crash := crashWin
	crashWinMu.Unlock()
	if crash != nil {
		crash.SetWindowButtonsTheme(source)
		crash.Invalidate()
	}
}
