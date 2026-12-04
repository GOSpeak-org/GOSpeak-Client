package main

import (
	"log"
	"sync/atomic"

	"github.com/egoist/mygo"
)

// quitPermission records that the application is on its way out.
//
// A native quit reaches OnBeforeQuit on every platform, before MyGo asks any
// window to close, and that is the only place the flag is raised: closing a
// window never ends the app, so the flag stays down until something asks for a
// real quit. It never goes back down either — MyGo treats a prevented OnClose
// as a veto of the whole quit, so every window must let its close through once
// the quit has started, and the crash window relies on that.
type quitPermission struct {
	active atomic.Bool
}

func newQuitPermission() *quitPermission { return &quitPermission{} }

func (p *quitPermission) beginQuit() { p.active.Store(true) }

func (p *quitPermission) hidesWindowClose() bool { return !p.active.Load() }

var quitting = newQuitPermission()

// hideOnClose builds an OnClose handler that hides a window instead of closing
// it, except while a native quit is in progress. MyGo's quit sequence treats a
// prevented OnClose as a veto and cancels the whole quit (prepareQuit), so even
// a hidden helper window such as the overlay must let its close go through on
// Cmd+Q, Dock Quit or the app menu.
func hideOnClose(hide func()) func(*mygo.CloseEvent) {
	return func(e *mygo.CloseEvent) {
		if !quitting.hidesWindowClose() {
			return
		}
		e.PreventDefault()
		hide()
	}
}

// closeOutcome is what closing the main window does.
type closeOutcome int

const (
	// closeOutcomeAsk asks the user: hide to tray, or quit.
	closeOutcomeAsk closeOutcome = iota
	// closeOutcomeHide hides the window and keeps the app in the tray.
	closeOutcomeHide
	// closeOutcomeQuit ends the app.
	closeOutcomeQuit
	// closeOutcomeAllow lets the window close as part of a quit already under
	// way; preventing it here would cancel that quit.
	closeOutcomeAllow
)

// decideMainWindowClose picks what a close of the main window does.
//
// A native quit always wins: the window must close or the quit is cancelled. A
// fatal crash comes next — the page is gone and hiding it would leave the user
// with a dead tray icon, so the window closes for real. Only then does the
// persisted preference apply.
func decideMainWindowClose(nativeQuit, crashed bool, action CloseAction) closeOutcome {
	switch {
	case nativeQuit:
		return closeOutcomeAllow
	case crashed:
		return closeOutcomeQuit
	case action == CloseActionTray:
		return closeOutcomeHide
	case action == CloseActionQuit:
		return closeOutcomeQuit
	default:
		return closeOutcomeAsk
	}
}

// handleMainWindowClose decides what the main window's close button does.
//
// The handler returns before the dialog is answered: MyGo needs a synchronous
// verdict on the close, so the window is kept open here and the answer decides
// what happens next.
func handleMainWindowClose(e *mygo.CloseEvent) {
	outcome := decideMainWindowClose(
		!quitting.hidesWindowClose(),
		hasFatalCrash(),
		currentCloseAction(),
	)
	switch outcome {
	case closeOutcomeAllow:
		return
	case closeOutcomeHide:
		e.PreventDefault()
		hideMainWindow()
	case closeOutcomeQuit:
		e.PreventDefault()
		requestQuit()
	default:
		e.PreventDefault()
		askCloseAction(applyCloseAnswer)
	}
}

// applyCloseAnswer acts on the close dialog's answer and remembers it when the
// user asked to. A quit that started while the dialog was open wins: acting on
// a stale answer would re-hide a window the quit already closed.
func applyCloseAnswer(action CloseAction, remember bool) {
	if !quitting.hidesWindowClose() {
		return
	}
	if remember {
		if err := setCloseAction(action); err != nil {
			log.Printf("[GOSpeak] failed to save close action: %v", err)
		}
	}
	if action == CloseActionQuit {
		requestQuit()
		return
	}
	hideMainWindow()
}

// showMainWindow brings the main window back from the tray, restoring it when
// minimized, and gives it focus.
func showMainWindow() {
	if mainWindow == nil {
		return
	}
	mainWindow.Show()
	mainWindow.Restore()
	mainWindow.Focus()
}

// hideMainWindow hides the main window without closing it, so the process
// (and its socket, media session and tray icon) stays alive.
func hideMainWindow() {
	if mainWindow != nil {
		mainWindow.Hide()
	}
}

// initLifecycle wires the "close hides, tray keeps running" behaviour and the
// entry points that bring the window back.
func initLifecycle() {
	// Closing the last window must not quit: the tray keeps the app alive.
	mygo.App.OnWindowAllClosed(func() {})

	// MyGo fires this for Cmd+Q, Dock Quit, the app menu and system logout on
	// every platform. It runs before any window close, so window handlers can
	// tell a real quit from the user merely closing the window.
	mygo.App.OnBeforeQuit(func(*mygo.QuitEvent) { quitting.beginQuit() })

	// Overlay configuration writes are debounced (overlay.go); quitting must
	// flush a change made right before the user closed the app.
	mygo.App.OnWillQuit(func(*mygo.QuitEvent) { flushOverlayConfig() })

	if mainWindow != nil {
		mainWindow.OnClose(handleMainWindowClose)
	}

	// Dock icon click (macOS) reopens the hidden window.
	mygo.App.OnActivate(func(hasVisibleWindows bool) {
		if !hasVisibleWindows {
			showMainWindow()
		}
	})

	// A second launch focuses the running instance instead of starting a new
	// process.
	mygo.App.OnSecondInstance(func([]string, string) { showMainWindow() })
}

// requestQuit starts the normal application quit sequence and is the only way
// the app ends. OnBeforeQuit marks the quit before MyGo closes windows, so
// every close handler lets its window go.
func requestQuit() {
	mygo.App.Quit()
}
