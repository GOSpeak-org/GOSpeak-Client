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
	closeDialogWidth  = 480
	closeDialogHeight = 248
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
	closeDlg.mu.Lock()
	if w := closeDlg.win; w != nil {
		closeDlg.mu.Unlock()
		w.Show()
		w.Focus()
		return
	}
	state := &closeDialogState{answer: answer}
	w := mygo.NewWindow(mygo.WindowOptions{
		Title:             "关闭 GOSpeak",
		Width:             closeDialogWidth,
		Height:            closeDialogHeight,
		Parent:            mainWindow,
		Modal:             true,
		DisableResize:     true,
		DisableMinimize:   true,
		DisableMaximize:   true,
		DisableFullScreen: true,
		// Fills the window until the first frame paints, in the page's
		// background, so opening the dialog does not flash another colour.
		BackgroundColor: "light-dark(#f8f8f8, #17181b)",
		Content:         ui.View(func(c *ui.Context) { closeDialogView(c, state) }),
	})
	closeDlg.win = w
	closeDlg.state = state
	closeDlg.mu.Unlock()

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
func closeDialogView(c *ui.Context, state *closeDialogState) {
	// The dialog draws in the app's own palette (see apptheme.go), not the
	// system's: it must look like the window it is asking about.
	c.SetTheme(nativeTheme())

	// Escape and Return both take the safe answer: hiding keeps the call up.
	c.OnShortcut(0, ui.KeyEscape, func() { answerCloseDialog(state, CloseActionTray) })
	c.OnShortcut(0, ui.KeyEnter, func() { answerCloseDialog(state, CloseActionTray) })

	ui.Column(c).Fill().Padding(20).Gap(12).Children(func() {
		ui.Text(c, "关闭 GOSpeak 窗口？").FontSize(16).Bold()

		ui.Text(c, "隐藏到托盘：GOSpeak 继续在后台运行，通话与消息提醒不受影响。").
			FontSize(13).
			Wrap()
		ui.Text(c, "退出应用：结束 GOSpeak，断开当前语音房间。").
			FontSize(13).
			Wrap().
			TextColor(c.Theme().TextMuted)

		ui.Box(c).Grow(1)

		ui.Checkbox(c, &state.remember, "记住我的选择，不再询问")

		ui.Row(c).Gap(8).Justify(ui.Start).Children(func() {
			if ui.PrimaryButton(c, "隐藏到托盘").Clicked() {
				answerCloseDialog(state, CloseActionTray)
			}
			if ui.Button(c, "退出应用").Clicked() {
				answerCloseDialog(state, CloseActionQuit)
			}
		})
	})
}
