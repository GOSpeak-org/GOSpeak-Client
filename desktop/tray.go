package main

import (
	"context"
	"fmt"
	"log"
	"runtime"
	"sync"

	"github.com/egoist/mygo"
)

// TrayItem mirrors the menu model sent from the web frontend
// (packages/desktop createSystemTray). Keep field names in sync with the TS
// side so the generated client stays typed.
type TrayItem struct {
	ID        string `json:"id"`
	Label     string `json:"label"`
	Separator bool   `json:"separator,omitempty"`
	Disabled  bool   `json:"disabled,omitempty"`
}

// TrayVoiceState is the voice state the main window relays to the host so the
// tray panel can draw it. The page owns this state: the host only renders it
// and reports back the changes it gets. Keep the JSON tags in sync with
// TrayVoiceState in packages/desktop/src/capabilities/tray.ts.
type TrayVoiceState struct {
	Connected               bool    `json:"connected"`
	RoomName                string  `json:"roomName"`
	InputMuted              bool    `json:"inputMuted"`
	OutputMuted             bool    `json:"outputMuted"`
	InputVolume             float64 `json:"inputVolume"`
	OutputVolume            float64 `json:"outputVolume"`
	SpeechRestricted        bool    `json:"speechRestricted"`
	SpeechRestrictionReason string  `json:"speechRestrictionReason"`
}

// Kinds of change the tray panel reports back to the page.
const (
	trayActionToggleInput     = "toggleInput"
	trayActionToggleOutput    = "toggleOutput"
	trayActionSetInputVolume  = "setInputVolume"
	trayActionSetOutputVolume = "setOutputVolume"
)

// TrayAction is one change made in the tray panel. The page applies it to its
// own stores (the single source of truth) and pushes the resulting state back
// through Tray.SetVoiceState, so a change it refuses simply reverts.
type TrayAction struct {
	Kind  string  `json:"kind"`
	Value float64 `json:"value,omitempty"`
}

// trayMenuClickEvent carries the clicked item's ID to the pages; the web side
// listens on "tray.menuClick" (packages/desktop tray.onMenuClick).
var trayMenuClickEvent = mygo.NewEvent[string](eventTrayMenuClick)

// trayActionEvent carries a tray panel change to the pages.
var trayActionEvent = mygo.NewEvent[TrayAction](eventTrayAction)

// trayHandle is the system tray icon, created once in WhenReady with the app
// favicon embedded in the frontend dist.
var trayHandle *mygo.Tray

// trayVoice is the last state the page pushed; the panel draws from it.
var trayVoice = struct {
	mu    sync.RWMutex
	state TrayVoiceState
}{}

// ensureTray creates the system tray icon (macOS menu bar / Windows taskbar /
// Linux appindicator). Platforms without tray support are ignored: NewTray
// reports an error and the app keeps working without it.
func ensureTray() {
	if trayHandle != nil {
		return
	}
	icon := trayIconPNG()
	if len(icon) == 0 {
		log.Printf("[GOSpeak] tray icon asset missing")
		return
	}
	t, err := mygo.NewTray(mygo.TrayOptions{
		ID: "gospeak-tray",
		// A template image: macOS tints it for the menu bar and Windows
		// whitens it on a dark taskbar, so the monochrome mark follows the
		// system appearance instead of sitting there as a coloured square.
		Icon:           icon,
		IconIsTemplate: true,
		ToolTip:        "GOSpeak",
	})
	if err != nil {
		log.Printf("[GOSpeak] tray unavailable: %v", err)
		return
	}
	trayHandle = t
	if runtime.GOOS != "linux" {
		t.OnClick(toggleTrayPanel)
		// A menu installed on the tray takes primary clicks away from the panel
		// on macOS, so install it only for the right-click popup and clear it
		// once the call returns. Windows shows the installed menu on right-click.
		t.OnRightClick(func() {
			t.SetMenu(trayContextMenu())
			defer t.SetMenu(nil)
			t.PopUpMenu()
		})
	} else {
		// Linux's AppIndicator reports neither clicks nor the icon's position,
		// so the menu is the only entry point and its first item opens the panel.
		t.SetMenu(trayContextMenu())
	}
}

// Tray exposes the system tray to the embedded web frontend. The icon itself
// is created at startup (ensureTray); these methods adjust the tooltip, the
// menu and the voice state its panel draws.
type Tray struct{}

func (Tray) SetTooltip(ctx context.Context, tooltip string) {
	if trayHandle != nil {
		trayHandle.SetToolTip(tooltip)
	}
}

// SetMenu replaces the tray's menu. A menu takes clicks away from the panel,
// so the frontend only sets one where the platform needs it.
func (Tray) SetMenu(ctx context.Context, items []TrayItem) {
	if trayHandle == nil {
		return
	}
	mis := make([]*mygo.MenuItem, 0, len(items))
	for _, it := range items {
		if it.Separator {
			mis = append(mis, mygo.Separator())
			continue
		}
		id := it.ID
		mis = append(mis, &mygo.MenuItem{
			ID:       id,
			Label:    it.Label,
			Disabled: it.Disabled,
			Click: func(*mygo.MenuItem, *mygo.Window) {
				_ = trayMenuClickEvent.Broadcast(id)
			},
		})
	}
	trayHandle.SetMenu(mygo.NewMenu(mis))
}

// SetVoiceState receives the voice state the main window relays and redraws
// the panel when it changes.
func (Tray) SetVoiceState(ctx context.Context, state TrayVoiceState) {
	trayVoice.mu.Lock()
	changed := trayVoice.state != state
	trayVoice.state = state
	trayVoice.mu.Unlock()
	if changed {
		invalidateTrayPanel()
	}
}

func currentTrayVoiceState() TrayVoiceState {
	trayVoice.mu.RLock()
	defer trayVoice.mu.RUnlock()
	return trayVoice.state
}

func (Tray) Show(ctx context.Context) { ensureTray() }

func (Tray) Hide(ctx context.Context) {
	closeTrayPanel()
	if trayHandle == nil {
		return
	}
	trayHandle.Destroy()
	trayHandle = nil
}

// emitTrayAction hands a panel change to the page, which owns the state.
func emitTrayAction(action TrayAction) {
	if err := trayActionEvent.Broadcast(action); err != nil {
		log.Printf("[GOSpeak] tray action %q: %v", action.Kind, err)
	}
}

// unsupportedError 构造带平台的未实现错误。
func unsupportedError(feature string) error {
	return fmt.Errorf("%s is not implemented on %s", feature, runtime.GOOS)
}
