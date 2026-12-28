package main

import (
	"testing"

	"github.com/egoist/mygo/ui"
)

// windowsCloseBar is the room Windows 11 takes for a close-only caption button
// (46 DIPs wide, 32 DIPs tall) over a window with a hidden title bar.
var windowsCloseBar = ui.TitleBar{Height: nativeTitleBarHeight, Right: 46, Bottom: nativeTitleBarHeight}

var macTrafficLightsBar = ui.TitleBar{Height: 28, Left: 80, Bottom: 21}

func TestNativeTitleBarClearsWindowControls(t *testing.T) {
	for _, tc := range []struct {
		name string
		bar  ui.TitleBar
	}{
		{"windows", windowsCloseBar},
		{"macos", macTrafficLightsBar},
	} {
		t.Run(tc.name, func(t *testing.T) {
			tt := ui.NewTester(func(c *ui.Context) {
				nativeTitleBarView(c, "关闭 GOSpeak")
			}, 480, 120)
			tt.SetTitleBar(tc.bar)
			bar, ok := tt.Find("关闭 GOSpeak")
			if !ok {
				t.Fatal("the title bar has no title")
			}
			if bar.X < tc.bar.Left+12-0.5 {
				t.Fatalf("title x = %v, overlapping the window controls ending at %v", bar.X, tc.bar.Left)
			}
			if right := bar.X + bar.W; right > 480-tc.bar.Right-12+0.5 {
				t.Fatalf("title right = %v, overlapping the window controls starting at %v", right, 480-tc.bar.Right)
			}
		})
	}
}

// Windows clips a native caption out of the window height, so the close dialog
// must lay out its whole question and both buttons inside the full height with
// a self-drawn title bar under the native close button.
func TestCloseDialogFitsUnderWindowsControls(t *testing.T) {
	state := &closeDialogState{answer: func(CloseAction, bool) {}}
	tt := closeDialogViewFor(t, state)
	tt.SetTitleBar(windowsCloseBar)

	if !tt.HasText("关闭 GOSpeak") {
		t.Fatal("the close dialog has no self-drawn title bar")
	}
	bar, ok := tt.Find("关闭 GOSpeak")
	if !ok {
		t.Fatal("the title bar has no title")
	}
	if bar.X+bar.W > closeDialogWidth-windowsCloseBar.Right+0.5 {
		t.Fatalf("title bar text overlaps the Windows close button: right = %v", bar.X+bar.W)
	}

	for _, label := range []string{"关闭 GOSpeak 窗口？", "隐藏到托盘", "退出应用", "记住我的选择，不再询问"} {
		r, ok := tt.Find(label)
		if !ok {
			t.Fatalf("missing %q", label)
		}
		if bottom := r.Y + r.H; bottom > closeDialogHeight-16 {
			t.Fatalf("%q ends at y = %v, too close to the bottom of %d", label, bottom, closeDialogHeight)
		}
	}
}

func TestCrashWindowHasSelfDrawnTitleBar(t *testing.T) {
	previous := crashState
	crashState = &crashInfo{Reason: "页面加载失败", Detail: "boom"}
	t.Cleanup(func() { crashState = previous })
	tt := ui.NewTester(crashView, crashWindowWidth, crashWindowHeight)
	tt.SetTitleBar(ui.TitleBar{Height: nativeTitleBarHeight, Right: 138, Bottom: nativeTitleBarHeight})
	if !tt.HasText("GOSpeak 遇到问题") {
		t.Fatal("the crash window has no self-drawn title bar")
	}
}
