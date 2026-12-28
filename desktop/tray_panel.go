package main

import (
	"runtime"
	"sync"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

// The tray panel: the card a click on the tray icon opens, drawn with native UI
// in the app's own theme (see apptheme.go). It mirrors the voice controls of
// the main window's user bar (web/src/components/chat/audioControl.tsx): mic
// and speaker toggles with their volume, then the window actions.
//
// The page owns the state. The panel draws what Tray.SetVoiceState last
// received and reports clicks back through the "tray.action" event, so the web
// side applies them to the same stores its own controls use and pushes the
// authoritative state back.

const (
	trayPanelWidth   = 300
	trayPanelPadding = 14
)

var speakerIcon = ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></svg>`))

var speakerOffIcon = ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/><line x1="3" x2="21" y1="3" y2="21"/></svg>`))

// trayPanel is the open panel, or nil. Windows are main-thread only.
var trayPanel *mygo.Window

// toggleTrayPanel opens the panel next to the tray icon, or closes it.
func toggleTrayPanel() {
	if trayPanel != nil {
		closeTrayPanel()
		return
	}
	if trayHandle == nil {
		return
	}
	// Popover gives macOS the system's own popover (material, arrow, and the
	// icon highlighted while it shows); elsewhere Shadow rounds and outlines
	// the flyout the way the system's menus are.
	// The sliders start from what the page last pushed; the switches and labels
	// are rebuilt from it every frame.
	trayPanelInput.sync = true
	panel := mygo.NewFlyout(mygo.FlyoutOptions{
		Tray:       trayHandle,
		Placement:  mygo.PlacementBottom,
		Gap:        4,
		MinWidth:   trayPanelWidth,
		MaxWidth:   trayPanelWidth,
		MaxHeight:  560,
		FitContent: true,
		Focusable:  true,
		Shadow:     true,
		Popover:    runtime.GOOS == "darwin",
		Content:    ui.View(trayPanelView),
	})
	trayPanel = panel
	panel.OnClosed(func() {
		if trayPanel == panel {
			trayPanel = nil
		}
	})
}

// closeTrayPanel closes the panel if it is open.
func closeTrayPanel() {
	if trayPanel != nil {
		trayPanel.Close()
	}
}

// invalidateTrayPanel redraws the panel after the state it shows changed. It
// posts to the main thread without waiting, so callers on IPC goroutines and
// before the app is running (unit tests) never block.
func invalidateTrayPanel() {
	mygo.App.WhenReady(func() {
		if trayPanel != nil {
			trayPanel.Invalidate()
		}
	})
}

// trayPanelInput is what the panel's widgets bind to. A widget keeps the
// address it was given, so these live outside the frame; the view seeds them
// from the page's state before building and reports the changes afterwards.
var trayPanelInput = struct {
	// The sliders keep the value the user drags. They are seeded when the panel
	// opens and never from a push, because the page's confirmation lags behind
	// the pointer by the round trip and would drag the thumb back mid-drag.
	inputVolume  float64
	outputVolume float64
	// sync asks the next frame to seed the sliders from the pushed state.
	sync bool
}{}

// trayPanelView draws the panel. It runs on the main thread, once per frame.
func trayPanelView(c *ui.Context) {
	// The panel draws in the app's own palette (see apptheme.go): the same
	// tokens the page resolved from theme.css, not the system's.
	c.SetTheme(nativeTheme())
	t := c.Theme()
	state := currentTrayVoiceState()
	if trayPanelInput.sync {
		trayPanelInput.sync = false
		trayPanelInput.inputVolume = clampPercent(state.InputVolume)
		trayPanelInput.outputVolume = clampPercent(state.OutputVolume)
	}

	c.Root().Background(ui.Transparent)
	// The flyout fits its content (FitContent): the card is as tall as what it
	// draws, so it must not fill the window it is measured in.
	box := ui.Column(c)
	switch {
	case c.Vibrancy():
		// The system popover draws the material behind it (macOS).
	case runtime.GOOS == "windows":
		// Windows 11 rounds and outlines the flyout itself.
		box.Background(t.Surface)
	default:
		box.Background(t.Surface).Radius(12).Border(1, t.Border)
	}

	box.Padding(trayPanelPadding).Gap(t.Space(2.5)).Children(func() {
		trayPanelHeader(c, state)
		trayPanelAudioRow(c, state, true)
		trayPanelAudioRow(c, state, false)
		ui.Divider(c)
		trayPanelActions(c)
	})
}

// trayPanelHeader names the panel and says what the app is doing.
func trayPanelHeader(c *ui.Context, state TrayVoiceState) {
	t := c.Theme()
	subtitle := "未加入语音房"
	if state.Connected {
		subtitle = state.RoomName
		if subtitle == "" {
			subtitle = "已连接"
		}
	}
	ui.Row(c).AlignItems(ui.Center).Gap(t.Space(2)).Children(func() {
		ui.Text(c, "GOSpeak").FontSize(14).Bold().Grow(1)
		dot := ui.Box(c).Size(t.Space(1.5), t.Space(1.5)).Radius(t.Space(1))
		if state.Connected {
			dot.Background(t.Success)
		} else {
			dot.Background(t.TextMuted)
		}
	})
	ui.Text(c, subtitle).FontSize(12).TextColor(t.TextMuted).NoWrap()
}

// trayPanelAudioRow draws the mic (input) or speaker (output) control: the
// mute toggle over the level slider, as the user bar shows them.
func trayPanelAudioRow(c *ui.Context, state TrayVoiceState, input bool) {
	t := c.Theme()

	muted, label := state.OutputMuted, "扬声器"
	icon, mutedIcon := speakerIcon, speakerOffIcon
	restricted, reason := false, ""
	if input {
		muted, label = state.InputMuted, "麦克风"
		icon, mutedIcon = micIcon, micOffIcon
		restricted, reason = state.SpeechRestricted, state.SpeechRestrictionReason
	}

	ui.Column(c).Gap(t.Space(1)).Children(func() {
		ui.Row(c).AlignItems(ui.Center).Gap(t.Space(2)).Children(func() {
			shown, color := icon, t.Text
			switch {
			case muted:
				shown, color = mutedIcon, t.Danger
			case restricted:
				color = t.TextMuted
			}
			ui.Icon(c, shown).Size(t.Space(4), t.Space(4)).TextColor(color)
			ui.Column(c).Grow(1).Children(func() {
				ui.Text(c, label).FontSize(13)
				ui.Text(c, audioHint(muted, restricted, reason)).
					FontSize(11).TextColor(t.TextMuted).NoWrap()
			})
			if restricted {
				return
			}
			// The switch reads as "on = working", not "on = muted": an enabled
			// mic shows on, and turning it off mutes it. It is built from the
			// pushed state, so a change the page refuses reverts by itself.
			enabled := !muted
			if ui.Switch(c, &enabled).Label(label).Changed() {
				kind := trayActionToggleOutput
				if input {
					kind = trayActionToggleInput
				}
				emitTrayAction(TrayAction{Kind: kind})
			}
		})
		if restricted {
			return
		}
		ui.Row(c).AlignItems(ui.Center).Gap(t.Space(2)).Children(func() {
			bound := &trayPanelInput.outputVolume
			kind := trayActionSetOutputVolume
			if input {
				bound = &trayPanelInput.inputVolume
				kind = trayActionSetInputVolume
			}
			if ui.Slider(c, bound, 0, 100).Grow(1).Label(label + "音量").Changed() {
				emitVolumeAction(kind, clampPercent(*bound))
			}
			ui.Textf(c, "%d%%", int(clampPercent(*bound)+0.5)).
				FontSize(11).TextColor(t.TextMuted).Width(t.Space(9))
		})
	})
}

// audioHint is the muted state, or the reason it cannot be changed.
func audioHint(muted, restricted bool, reason string) string {
	switch {
	case restricted && reason != "":
		return "已被禁言：" + reason
	case restricted:
		return "已被禁言，仅收听模式"
	case muted:
		return "已静音"
	default:
		return "已开启"
	}
}

// clampPercent keeps a volume the page sent within the slider's range.
func clampPercent(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}

// trayPanelActions draws the window actions at the foot of the panel.
func trayPanelActions(c *ui.Context) {
	t := c.Theme()
	ui.Column(c).Gap(t.Space(0.5)).Children(func() {
		if trayPanelAction(c, t, "打开 GOSpeak") {
			// Closing the panel tears down the window this frame is drawn in, so
			// every action runs after the frame instead of inside it.
			afterTrayPanelFrame(func() {
				closeTrayPanel()
				showMainWindow()
			})
		}
		if trayPanelAction(c, t, trayOverlayLockLabel()) {
			afterTrayPanelFrame(func() {
				toggleOverlayLock()
				invalidateTrayPanel()
			})
		}
		if trayPanelAction(c, t, "退出 GOSpeak") {
			afterTrayPanelFrame(func() {
				closeTrayPanel()
				requestQuit()
			})
		}
	})
}

// afterTrayPanelFrame runs fn once the panel's current frame is done. WhenReady
// posts to the main thread without waiting, which is exactly what a handler
// reached from inside the view needs.
func afterTrayPanelFrame(fn func()) { mygo.App.WhenReady(fn) }

// trayPanelAction is one full-width row of the action list; it reports a click.
// ButtonBase centers its children, so the label is pushed to the start.
func trayPanelAction(c *ui.Context, t *ui.Theme, label string) bool {
	row := ui.ButtonBase(c).FillWidth().Padding(t.Space(1.5), t.Space(2)).Radius(t.Radius)
	row.Children(func() {
		ui.Text(c, label).FontSize(13).Grow(1).TextAlign(ui.Start)
	})
	return row.Clicked()
}

// trayOverlayLockLabel is the overlay lock action's label in the panel and the
// right-click menu. The host owns this state (its hotkey toggles it), so neither
// surface round-trips through the page.
func trayOverlayLockLabel() string {
	if (Overlay{}).GetLocked() {
		return "解锁覆盖层位置"
	}
	return "锁定覆盖层位置"
}

// trayContextMenu is the menu shown on right-click (Control-click on macOS)
// and, on Linux where AppIndicator only supports menus, on primary click.
// Primary clicks on macOS and Windows still open the themed panel.
func trayContextMenu() *mygo.Menu {
	return mygo.NewMenu([]*mygo.MenuItem{
		{Label: "打开面板", Click: func(*mygo.MenuItem, *mygo.Window) { toggleTrayPanel() }},
		{Label: "打开 GOSpeak", Click: func(*mygo.MenuItem, *mygo.Window) { showMainWindow() }},
		{Label: "隐藏到托盘", Click: func(*mygo.MenuItem, *mygo.Window) { hideMainWindow() }},
		{Label: trayOverlayLockLabel(), Click: func(*mygo.MenuItem, *mygo.Window) { toggleOverlayLock() }},
		mygo.Separator(),
		{Label: "退出 GOSpeak", Click: func(*mygo.MenuItem, *mygo.Window) { requestQuit() }},
	})
}

// Dragging a volume slider reports a value per pointer move, and every report
// is a JSON message to the page. actionThrottle keeps the first value of a
// window and sends the last one when the window closes, so a drag costs at
// most one message per interval while the final value always lands.
const trayVolumeInterval = 60 * time.Millisecond

// volumeThrottle is the throttle the panel's sliders report through.
var volumeThrottle = &actionThrottle{interval: trayVolumeInterval, send: emitTrayAction}

type actionThrottle struct {
	interval time.Duration
	send     func(TrayAction)

	mu      sync.Mutex
	last    time.Time
	pending *TrayAction
	timer   *time.Timer
}

// emit sends action now when the window is open, else after it closes.
func (t *actionThrottle) emit(action TrayAction) {
	t.mu.Lock()
	wait := t.interval - time.Since(t.last)
	if wait <= 0 {
		t.last = time.Now()
		t.mu.Unlock()
		t.send(action)
		return
	}
	t.pending = &action
	if t.timer == nil {
		t.timer = time.AfterFunc(wait, t.flush)
	}
	t.mu.Unlock()
}

// flush sends the value that closed the window.
func (t *actionThrottle) flush() {
	t.mu.Lock()
	t.timer = nil
	pending := t.pending
	t.pending = nil
	if pending != nil {
		t.last = time.Now()
	}
	t.mu.Unlock()
	if pending != nil {
		t.send(*pending)
	}
}

// emitVolumeAction reports a dragged volume, throttled.
func emitVolumeAction(kind string, value float64) {
	volumeThrottle.emit(TrayAction{Kind: kind, Value: value})
}
