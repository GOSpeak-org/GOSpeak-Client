package main

import (
	"testing"

	"github.com/egoist/mygo/ui"
)

// closeDialogViewFor renders the dialog view headlessly so its controls can be
// exercised without a native window. The state is registered as the open
// question, as showCloseDialog does, so answering finds it.
func closeDialogViewFor(t *testing.T, state *closeDialogState) *ui.Tester {
	t.Helper()
	closeDlg.mu.Lock()
	closeDlg.win = nil
	closeDlg.state = state
	closeDlg.mu.Unlock()
	t.Cleanup(func() {
		closeDlg.mu.Lock()
		closeDlg.win = nil
		closeDlg.state = nil
		closeDlg.mu.Unlock()
	})
	return ui.NewTester(func(c *ui.Context) { closeDialogView(c, state) }, closeDialogWidth, closeDialogHeight)
}

func TestCloseDialogShowsBothAnswersAndTheCheckbox(t *testing.T) {
	state := &closeDialogState{answer: func(CloseAction, bool) {}}
	tt := closeDialogViewFor(t, state)

	if !tt.HasText("隐藏到托盘") {
		t.Fatal("the dialog does not offer hiding to the tray")
	}
	if !tt.HasText("退出应用") {
		t.Fatal("the dialog does not offer quitting")
	}
	if !tt.HasText("记住我的选择，不再询问") {
		t.Fatal("the dialog does not offer remembering the choice")
	}
}

// The question is a native window, but it must read like the app's own dialog:
// the web DialogContent uses p-6 (24px), so the title starts at that inset.
func TestCloseDialogMatchesAppDialogInsets(t *testing.T) {
	state := &closeDialogState{answer: func(CloseAction, bool) {}}
	tt := closeDialogViewFor(t, state)
	tt.SetTitleBar(windowsCloseBar)

	title, ok := tt.Find("关闭 GOSpeak 窗口？")
	if !ok {
		t.Fatal("the dialog has no title")
	}
	if d := title.X - 24; d < -0.5 || d > 0.5 {
		t.Fatalf("title inset x = %v, want 24 (the app dialog's p-6)", title.X)
	}
	wantY := float32(nativeTitleBarHeight + 24)
	if d := title.Y - wantY; d < -0.5 || d > 0.5 {
		t.Fatalf("title inset y = %v, want %v (32px self-drawn bar + p-6)", title.Y, wantY)
	}
}

func TestCloseDialogHidesWhenTheHideButtonIsClicked(t *testing.T) {
	var answered []CloseAction
	state := &closeDialogState{answer: func(action CloseAction, _ bool) {
		answered = append(answered, action)
	}}
	tt := closeDialogViewFor(t, state)

	if err := tt.Click("隐藏到托盘"); err != nil {
		t.Fatalf("clicking hide: %v", err)
	}
	tt.Frame()

	if len(answered) != 1 || answered[0] != CloseActionTray {
		t.Fatalf("answered %v, want [tray]", answered)
	}
}

func TestCloseDialogQuitsWhenTheQuitButtonIsClicked(t *testing.T) {
	var answered []CloseAction
	state := &closeDialogState{answer: func(action CloseAction, _ bool) {
		answered = append(answered, action)
	}}
	tt := closeDialogViewFor(t, state)

	if err := tt.Click("退出应用"); err != nil {
		t.Fatalf("clicking quit: %v", err)
	}
	tt.Frame()

	if len(answered) != 1 || answered[0] != CloseActionQuit {
		t.Fatalf("answered %v, want [quit]", answered)
	}
}

func TestCloseDialogReportsTheRememberedCheckbox(t *testing.T) {
	var remembered bool
	state := &closeDialogState{answer: func(_ CloseAction, remember bool) {
		remembered = remember
	}}
	tt := closeDialogViewFor(t, state)

	if err := tt.Click("记住我的选择，不再询问"); err != nil {
		t.Fatalf("clicking the checkbox: %v", err)
	}
	if err := tt.Click("退出应用"); err != nil {
		t.Fatalf("clicking quit: %v", err)
	}
	tt.Frame()

	if !remembered {
		t.Fatal("the checked \"don't ask again\" was not reported")
	}
}

func TestCloseDialogEscapeHides(t *testing.T) {
	var answered []CloseAction
	state := &closeDialogState{answer: func(action CloseAction, _ bool) {
		answered = append(answered, action)
	}}
	tt := closeDialogViewFor(t, state)

	tt.Key(0, ui.KeyEscape)
	tt.Frame()

	if len(answered) != 1 || answered[0] != CloseActionTray {
		t.Fatalf("Escape answered %v, want [tray]", answered)
	}
}

func TestCloseDialogReportsOneAnswerOnly(t *testing.T) {
	answered := 0
	state := &closeDialogState{answer: func(CloseAction, bool) { answered++ }}
	tt := closeDialogViewFor(t, state)

	if err := tt.Click("隐藏到托盘"); err != nil {
		t.Fatalf("clicking hide: %v", err)
	}
	if err := tt.Click("退出应用"); err != nil {
		// The view is rebuilt after the answer, so the second click may miss;
		// either way the answer must stay single.
		t.Logf("second click: %v", err)
	}
	tt.Frame()

	if answered != 1 {
		t.Fatalf("reported %d answers, want 1", answered)
	}
}
