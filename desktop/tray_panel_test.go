package main

import (
	"context"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"
)

// recorder collects what a throttle sends, so the timing rules can be checked
// without a running app or a real panel.
func newRecorder() (*actionThrottle, *[]TrayAction) {
	var sent []TrayAction
	t := &actionThrottle{
		interval: 50 * time.Millisecond,
		send:     func(a TrayAction) { sent = append(sent, a) },
	}
	return t, &sent
}

func TestActionThrottleSendsFirstValueAtOnce(t *testing.T) {
	t1, sent := newRecorder()
	t1.emit(TrayAction{Kind: trayActionSetInputVolume, Value: 55})
	if len(*sent) != 1 || (*sent)[0].Value != 55 {
		t.Fatalf("sent %+v, want one action of 55", *sent)
	}
}

func TestActionThrottleCoalescesWithinTheWindow(t *testing.T) {
	t2, sent := newRecorder()
	t2.emit(TrayAction{Kind: trayActionSetOutputVolume, Value: 10})
	t2.emit(TrayAction{Kind: trayActionSetOutputVolume, Value: 20})
	t2.emit(TrayAction{Kind: trayActionSetOutputVolume, Value: 30})
	if len(*sent) != 1 {
		t.Fatalf("sent %+v, want only the first value before the window closes", *sent)
	}

	// The value that closed the window is the last one, not the first.
	t2.flush()
	if len(*sent) != 2 || (*sent)[1].Value != 30 {
		t.Fatalf("after flush sent %+v, want the last value 30", *sent)
	}

	// Nothing pending: a second flush sends nothing.
	t2.flush()
	if len(*sent) != 2 {
		t.Fatalf("second flush sent %+v, want no more", *sent)
	}
}

func TestActionThrottleOpensAgainAfterTheInterval(t *testing.T) {
	t3, sent := newRecorder()
	t3.emit(TrayAction{Kind: trayActionSetOutputVolume, Value: 10})
	t3.mu.Lock()
	t3.last = time.Now().Add(-time.Second) // the window has passed
	t3.mu.Unlock()

	t3.emit(TrayAction{Kind: trayActionSetOutputVolume, Value: 40})
	if len(*sent) != 2 || (*sent)[1].Value != 40 {
		t.Fatalf("sent %+v, want the value sent at once after the window", *sent)
	}
}

// The panel view must draw with the app's palette and produce real pixels for
// every voice state it can be handed; a view that panics or paints nothing
// would leave an empty card on screen.
func TestTrayPanelViewRendersEveryState(t *testing.T) {
	states := []TrayVoiceState{
		{},
		{Connected: true, RoomName: "开黑房", InputVolume: 70, OutputVolume: 40},
		{Connected: true, InputMuted: true, OutputMuted: true},
		{Connected: true, SpeechRestricted: true, SpeechRestrictionReason: "刷屏"},
	}
	prev := currentTrayVoiceState()
	t.Cleanup(func() {
		trayVoice.mu.Lock()
		trayVoice.state = prev
		trayVoice.mu.Unlock()
	})

	for _, state := range states {
		(Tray{}).SetVoiceState(context.Background(), state)
		img := ui.Render(trayPanelView, trayPanelWidth, 260, 1)
		if img == nil {
			t.Fatalf("state %+v rendered nothing", state)
		}
		// The card paints its surface: at least one pixel must be opaque.
		opaque := false
		for i := 3; i < len(img.Pix); i += 4 {
			if img.Pix[i] != 0 {
				opaque = true
				break
			}
		}
		if !opaque {
			t.Fatalf("state %+v painted a fully transparent card", state)
		}
	}
}
