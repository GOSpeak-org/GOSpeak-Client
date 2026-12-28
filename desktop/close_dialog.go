package main

// 关闭主窗口的确认弹窗：用 MyGo 的 ui 包画一个独立的原生窗口（Modal 子窗口，
// macOS 上是主窗口的 sheet），而不是系统 MessageBox —— 按钮顺序、文案与
// "不再询问" 勾选都由本应用决定，跨平台一致。
//
// 流程见 lifecycle.go：主窗口 OnClose 先拦下，再由这里问，答案决定隐藏还是退出。

import (
	"sync"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

const (
	// 与 Web 的 DialogContent（max-w-lg = 512）同宽，减少说明文案换行；
	// 高度留出自绘标题栏（32）、p-6 内边距以及 Windows 字体下说明文案换行的余量，
	// 保证按钮不会被裁切。
	closeDialogWidth  = 512
	closeDialogHeight = 336
)

// closeDialogState is what the dialog draws and what answering reads.
type closeDialogState struct {
	remember bool
	// answer runs once with the choice; the caller persists it when asked to.
	answer func(action CloseAction, remember bool)
}

var closeDlg struct {
	mu    sync.Mutex
	win   *mygo.Window
	state *closeDialogState
}

// askCloseAction shows the close dialog, or brings it forward when it is
// already open. Window construction must happen on the main thread, and the
// close handler that asks may run elsewhere.
func askCloseAction(answer func(action CloseAction, remember bool)) {
	mygo.App.WhenReady(func() { showCloseDialog(answer) })
}

// showCloseDialog builds the dialog the first time and shows it. Main thread
// only.
func showCloseDialog(answer func(action CloseAction, remember bool)) {
	// Before the first frame paints, fill the window with the page's resolved
	// background; the fallback follows the system appearance.
	themeState.mu.RLock()
	bg := themeState.tokens.Background
	themeState.mu.RUnlock()
	if bg == "" {
		bg = "light-dark(#f8f8f8, #17181b)"
	}

	closeDlg.mu.Lock()
	if w := closeDlg.win; w != nil {
		closeDlg.mu.Unlock()
		w.Show()
		w.Focus()
		return
	}
	state := &closeDialogState{answer: answer}
	w := mygo.NewWindow(mygo.WindowOptions{
		Title:                "关闭 GOSpeak",
		Width:                closeDialogWidth,
		Height:               closeDialogHeight,
		Parent:               mainWindow,
		Modal:                true,
		DisableResize:        true,
		DisableMinimize:      true,
		DisableMaximize:      true,
		DisableFullScreen:    true,
		BackgroundColor:      bg,
		TitleBarStyle:        mygo.TitleBarHidden,
		TitleBarHeight:       nativeTitleBarHeight,
		TrafficLightPosition: &mygo.Point{X: 20, Y: 9},
		Content:              ui.View(func(c *ui.Context) { closeDialogView(c, state) }),
	})
	closeDlg.win = w
	closeDlg.state = state
	closeDlg.mu.Unlock()
	syncNativeWindowButtons()

	// Closing the dialog itself hides: dismissing a question must never end a
	// call the user did not mean to end.
	w.OnClose(func(e *mygo.CloseEvent) {
		if !quitting.hidesWindowClose() {
			// A native quit is closing every window. Vetoing it here would
			// cancel the whole quit, so the question is dropped instead.
			closeDlg.mu.Lock()
			closeDlg.win = nil
			closeDlg.state = nil
			closeDlg.mu.Unlock()
			return
		}
		e.PreventDefault()
		answerCloseDialog(state, CloseActionTray)
	})
}

// answerCloseDialog closes the dialog and reports the choice. A second answer,
// from a close already under way, finds nothing left to report.
func answerCloseDialog(state *closeDialogState, action CloseAction) {
	closeDlg.mu.Lock()
	current := closeDlg.state
	w := closeDlg.win
	closeDlg.win = nil
	closeDlg.state = nil
	closeDlg.mu.Unlock()
	if current == nil || current != state {
		return
	}

	// Destroy is posted, not run here: the answer arrives from inside a ui
	// build pass or the window's own close, and closing the window from there
	// would re-enter what is still running.
	if w != nil {
		mygo.App.WhenReady(func() { w.Destroy() })
	}
	state.answer(action, state.remember)
}

// closeDialogView draws the question and its answers. The confirming action is
// the leftmost button, on every platform.
//
// This is a native window (it must still work while the page is closing), but
// it speaks the app's dialog language from packages/components: p-6 insets,
// a text-lg/600 title, text-sm muted copy and h-9 rounded-sm buttons. Colors
// come from nativeTheme(), i.e. the same tokens the page resolves.
func closeDialogView(c *ui.Context, state *closeDialogState) {
	c.SetTheme(nativeTheme())
	t := c.Theme()

	// Escape and Return both take the safe answer: hiding keeps the call up.
	c.OnShortcut(0, ui.KeyEscape, func() { answerCloseDialog(state, CloseActionTray) })
	c.OnShortcut(0, ui.KeyEnter, func() { answerCloseDialog(state, CloseActionTray) })

	ui.Column(c).Fill().Children(func() {
		nativeTitleBarView(c, "关闭 GOSpeak")
		ui.Column(c).Fill().Padding(t.Space(6)).Gap(t.Space(4)).Children(func() {
			ui.Column(c).Gap(t.Space(1)).Children(func() {
				ui.Text(c, "关闭 GOSpeak 窗口？").FontSize(18).FontWeight(600)
				ui.Text(c, "隐藏到托盘：GOSpeak 继续在后台运行，通话与消息提醒不受影响。").
					FontSize(14).
					TextColor(t.TextMuted).
					Wrap()
				ui.Text(c, "退出应用：结束 GOSpeak，断开当前语音房间。").
					FontSize(14).
					TextColor(t.TextMuted).
					Wrap()
			})

			ui.Box(c).Grow(1)

			ui.Checkbox(c, &state.remember, "记住我的选择，不再询问").FontSize(14)

			ui.Row(c).Gap(t.Space(2)).Justify(ui.Start).Children(func() {
				if ui.PrimaryButton(c, "隐藏到托盘").
					PaddingY(10).
					PaddingX(t.Space(3)).
					Radius(4).
					FontSize(14).
					FontWeight(500).
					Clicked() {
					answerCloseDialog(state, CloseActionTray)
				}
				if ui.Button(c, "退出应用").
					PaddingY(10).
					PaddingX(t.Space(3)).
					Radius(4).
					FontSize(14).
					FontWeight(500).
					Clicked() {
					answerCloseDialog(state, CloseActionQuit)
				}
			})
		})
	})
}
