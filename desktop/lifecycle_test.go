package main

import (
	"testing"

	"github.com/egoist/mygo"
)

func TestQuitPermissionIsOneWay(t *testing.T) {
	p := newQuitPermission()

	if !p.hidesWindowClose() {
		t.Fatal("ordinary window close must hide to tray")
	}

	p.beginQuit()
	if p.hidesWindowClose() {
		t.Fatal("native quit must close every window and terminate the app")
	}

	// Nothing turns it back: a quit that has started closes every window.
	p.beginQuit()
	if p.hidesWindowClose() {
		t.Fatal("a quit that has started must stay a quit")
	}
}

func TestHideOnCloseLetsNativeQuitCloseWindow(t *testing.T) {
	quitting.beginQuit()
	t.Cleanup(func() { quitting = newQuitPermission() })

	hideCalled := false
	handler := hideOnClose(func() { hideCalled = true })
	e := &mygo.CloseEvent{}
	handler(e)

	if e.DefaultPrevented() {
		t.Fatal("a hidden window must not veto a native quit, or Cmd+Q is cancelled")
	}
	if hideCalled {
		t.Fatal("a hidden window must not re-hide itself during a native quit")
	}
}

func TestHideOnCloseHidesOrdinaryClose(t *testing.T) {
	quitting = newQuitPermission()

	hideCalled := false
	handler := hideOnClose(func() { hideCalled = true })
	e := &mygo.CloseEvent{}
	handler(e)

	if !e.DefaultPrevented() {
		t.Fatal("an ordinary close must be prevented so the window hides to tray")
	}
	if !hideCalled {
		t.Fatal("an ordinary close must hide the window")
	}
}

func TestDecideMainWindowClose(t *testing.T) {
	cases := []struct {
		name     string
		quit     bool
		crashed  bool
		action   CloseAction
		expected closeOutcome
	}{
		{"a native quit lets the window close", true, false, CloseActionAsk, closeOutcomeAllow},
		{"a native quit wins over a crash", true, true, CloseActionTray, closeOutcomeAllow},
		{"a native quit wins over the preference", true, false, CloseActionQuit, closeOutcomeAllow},
		{"a crash quits instead of hiding", false, true, CloseActionTray, closeOutcomeQuit},
		{"a crash quits instead of asking", false, true, CloseActionAsk, closeOutcomeQuit},
		{"remembered tray hides", false, false, CloseActionTray, closeOutcomeHide},
		{"remembered quit quits", false, false, CloseActionQuit, closeOutcomeQuit},
		{"ask shows the dialog", false, false, CloseActionAsk, closeOutcomeAsk},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := decideMainWindowClose(tc.quit, tc.crashed, tc.action)
			if got != tc.expected {
				t.Fatalf("decideMainWindowClose(%v, %v, %q) = %v, want %v",
					tc.quit, tc.crashed, tc.action, got, tc.expected)
			}
		})
	}
}

func TestApplyCloseAnswerRememberedHidesWithoutWriting(t *testing.T) {
	dir := useUserData(t)
	resetAppConfig(t)
	quitting = newQuitPermission()

	// Without "remember", the choice applies to this close only.
	applyCloseAnswer(CloseActionTray, false)

	if got := currentCloseAction(); got != CloseActionAsk {
		t.Fatalf("close action = %q, want %q: an unremembered answer must not persist",
			got, CloseActionAsk)
	}
	if configFileExists(dir, appConfigFileName) {
		t.Fatal("an unremembered answer wrote the config file")
	}
}

func TestApplyCloseAnswerRememberedPersists(t *testing.T) {
	useUserData(t)
	resetAppConfig(t)
	quitting = newQuitPermission()

	applyCloseAnswer(CloseActionTray, true)

	if got := currentCloseAction(); got != CloseActionTray {
		t.Fatalf("close action = %q, want %q", got, CloseActionTray)
	}
}

func TestApplyCloseAnswerIgnoresAQuitAlreadyUnderWay(t *testing.T) {
	useUserData(t)
	resetAppConfig(t)
	quitting.beginQuit()
	t.Cleanup(func() { quitting = newQuitPermission() })

	// The dialog answered after Cmd+Q started closing everything: a stale
	// answer must neither hide a closed window nor rewrite the preference.
	applyCloseAnswer(CloseActionTray, true)

	if got := currentCloseAction(); got != CloseActionAsk {
		t.Fatalf("close action = %q, want %q", got, CloseActionAsk)
	}
}
