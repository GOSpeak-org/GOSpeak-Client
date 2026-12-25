package main

import (
	"log"
	"runtime"
	"sync"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

// The floating window is kept out of overlayCfg: it is created on demand (see
// ensureOverlayWindow) and needs its own lock, so that building it never
// serializes against the state broadcast paths.
var (
	overlayWinMu sync.Mutex
	overlayWin   *mygo.Window
)

// overlayWindow returns the floating window, or nil when it has not been built
// yet (the overlay is off until the user enables it).
func overlayWindow() *mygo.Window {
	overlayWinMu.Lock()
	defer overlayWinMu.Unlock()
	return overlayWin
}

// toggleOverlayVisibility is the visibility hotkey action: an explicit user
// intent, allowed in every policy. In the automatic policies it overrides the
// computed decision until that decision flips.
func toggleOverlayVisibility() {
	overlayCfg.mu.Lock()
	target := !overlayCfg.visible
	if overlayCfg.policy != overlayPolicyManual {
		o := target
		overlayCfg.manualOverride = &o
	}
	overlayCfg.mu.Unlock()
	setOverlayVisible(target)
}

// toggleOverlayLock is the lock/unlock hotkey action.
func toggleOverlayLock() {
	overlayCfg.mu.Lock()
	locked := overlayCfg.locked
	overlayCfg.mu.Unlock()
	setOverlayLocked(!locked)
}

// evaluateOverlayPolicy applies the automatic display decision, if any. It
// runs whenever inputs change (enabled/policy/snapshot/app activation).
func evaluateOverlayPolicy() {
	overlayCfg.mu.Lock()
	if !overlayCfg.enabled || overlayCfg.policy == overlayPolicyManual {
		overlayCfg.mu.Unlock()
		return
	}
	policy := overlayCfg.policy
	connected := overlayCfg.snap.Connected
	overlayCfg.mu.Unlock()

	want := policyWants(policy, connected, overlayAppActive())

	overlayCfg.mu.Lock()
	if want != overlayCfg.lastAutoWant {
		// The underlying condition flipped: drop the user's stale override.
		overlayCfg.lastAutoWant = want
		overlayCfg.manualOverride = nil
	}
	var target bool
	if overlayCfg.manualOverride != nil {
		target = *overlayCfg.manualOverride
	} else {
		target = want
	}
	overlayCfg.mu.Unlock()
	setOverlayVisible(target)
}

// overlayAppActive reports whether GOSpeak is the app the user is in. It reads
// the value cached by the activation callbacks instead of calling
// mygo.App.IsActive() directly: that call posts to the main loop and blocks
// until it is drained, which deadlocks the app when the policy is evaluated
// from a main-loop callback (OnDidBecomeActive/OnDidResignActive) and stalls
// it under the frequent PushState/ticker evaluations. It stays a variable so
// tests can answer without a running app.
var overlayAppActive = func() bool {
	overlayCfg.mu.Lock()
	defer overlayCfg.mu.Unlock()
	return overlayCfg.appActive
}

// overlayPolicyInterval is the fallback poll for "auto". Activation events
// (OnDidBecomeActive / OnDidResignActive) drive it on macOS, but mygo v0.8.3
// fires those only on darwin; on Windows/Linux the foreground app has no event
// source, so a slow ticker keeps "auto" correct without burning CPU.
const overlayPolicyInterval = time.Second

// startOverlayPolicyLoop re-evaluates the automatic policies periodically. It
// is cheap: evaluateOverlayPolicy is a no-op for manual or disabled, and
// setOverlayVisible returns early when the decision is unchanged.
func startOverlayPolicyLoop() {
	go func() {
		ticker := time.NewTicker(overlayPolicyInterval)
		defer ticker.Stop()
		for range ticker.C {
			// On platforms without activation events (Windows/Linux) the cached
			// state would otherwise go stale. Refresh it here, off the main loop:
			// this goroutine can block on the round-trip without stalling the UI.
			// macOS gets exact updates from the OnDidBecomeActive /
			// OnDidResignActive callbacks, so it skips the per-second IsActive()
			// round-trip to the main loop and only re-evaluates the cheap policy.
			if runtime.GOOS != "darwin" {
				active := mygo.App.IsActive()
				overlayCfg.mu.Lock()
				overlayCfg.appActive = active
				overlayCfg.mu.Unlock()
			}
			evaluateOverlayPolicy()
		}
	}()
}

// registerOverlayHotkeys (re)binds the two global shortcuts to the persisted
// accelerators. Must run after the app is ready; failures are logged and
// non-fatal (e.g. the accelerator is taken by another app).
func registerOverlayHotkeys() {
	overlayCfg.mu.Lock()
	hotkey := overlayCfg.hotkey
	lockHotkey := overlayCfg.lockHotkey
	registered := overlayCfg.registeredHotkey
	registeredLock := overlayCfg.registeredLockHotkey
	overlayCfg.mu.Unlock()

	if registered != hotkey {
		if registered != "" {
			mygo.GlobalShortcut.Unregister(registered)
		}
		if hotkey != "" {
			if err := mygo.GlobalShortcut.Register(hotkey, toggleOverlayVisibility); err != nil {
				log.Printf("[GOSpeak] overlay hotkey %q unavailable: %v", hotkey, err)
			}
		}
		overlayCfg.mu.Lock()
		overlayCfg.registeredHotkey = hotkey
		overlayCfg.mu.Unlock()
	}
	if registeredLock != lockHotkey {
		if registeredLock != "" {
			mygo.GlobalShortcut.Unregister(registeredLock)
		}
		if lockHotkey != "" {
			if err := mygo.GlobalShortcut.Register(lockHotkey, toggleOverlayLock); err != nil {
				log.Printf("[GOSpeak] overlay lock hotkey %q unavailable: %v", lockHotkey, err)
			}
		}
		overlayCfg.mu.Lock()
		overlayCfg.registeredLockHotkey = lockHotkey
		overlayCfg.mu.Unlock()
	}
}

// createOverlayWindow builds the floating overlay window (always hidden at
// creation; the display policy and hotkeys decide when it shows).
//
// Panel: a window of launchers and quick entries, floating above every app on
// every Space and over apps in full screen, out of the taskbar and the window
// cycle, without activating the app when it shows. That is what makes the
// overlay sit on a borderless full-screen game.
//
// Content: the HUD is drawn by MyGo's own ui package, on the GPU, so the
// overlay costs no second WebView or JavaScript runtime.
//
// Window look: frameless + transparent + DisableShadow — no title bar, no
// opaque background, no system shadow; the content draws the member list
// directly over the game. StateKey persists the user-dragged position.
//
// Main thread only (mygo builds windows there); call it through
// ensureOverlayWindow unless already inside App.WhenReady.
//
// width and height are computed by the caller BEFORE it takes overlayWinMu:
// hudWindowSize -> hudScale -> overlayDisplayWidth -> overlayWindow locks
// overlayWinMu, so sizing here while the caller holds that lock self-deadlocks.
func createOverlayWindow(width, height int) *mygo.Window {
	overlayCfg.mu.Lock()
	opacity := overlayCfg.opacity
	locked := overlayCfg.locked
	protect := overlayCfg.contentProtection
	overlayCfg.mu.Unlock()

	w := mygo.NewWindow(mygo.WindowOptions{
		Title:   "GOSpeak Overlay " + version,
		Content: ui.View(hudView(overlayHUD)),
		// Panel 是覆盖层的核心：浮在所有应用之上、跟随 Space、能盖住别人的全屏。
		Panel: true,
		// 无边框 + 透明 + 无阴影：覆盖层不是"一个窗口"，而是浮在游戏上的内容。
		Frameless:     true,
		DisableClose:  true,
		Transparent:   true,
		DisableShadow: true,
		AlwaysOnTop:   true,
		SkipTaskbar:   true,
		DisableResize: true,
		Opacity:       opacity,
		Width:         width,
		Height:        height,
		// X/Y 均非零时不居中（mygo 在 X、Y 同时为零时才自动居中）。
		X:        24,
		Y:        24,
		StateKey: "overlay",
		Hidden:   true,
	})
	// 覆盖层平时只隐藏不销毁：Escape 关闭 NSPanel 的路径必须拦下，
	// DisableClose 管不到它（mygo 的 ShouldClose 不看 Closable）。
	// 但原生退出（Cmd+Q 等）时不能拦：mygo 把任何 OnClose 的 PreventDefault
	// 当作对整个退出的否决，后台隐藏的覆盖层会让应用永远退不出去。
	w.OnClose(hideOnClose(w.Hide))
	w.SetIgnoreMouseEvents(locked)
	w.SetContentProtection(protect)
	return w
}

// ensureOverlayWindow builds the floating window the first time it is needed.
//
// The overlay is off by default, and its window holds a native ui view: creating
// it at launch would add a window and a GPU surface for a feature most users
// never turn on. So it is built on the first real use — the switch being turned
// on, or something showing it — and the creation callback honours a show that
// was requested in the meantime.
func ensureOverlayWindow() {
	overlayWinMu.Lock()
	exists := overlayWin != nil
	overlayWinMu.Unlock()
	if exists {
		return
	}
	// Build inside WhenReady/postMain: window construction must happen on the
	// main thread, and posting it also keeps this safe when called from the
	// policy ticker or an IPC handler.
	mygo.App.WhenReady(func() {
		// Size the HUD before taking overlayWinMu: hudWindowSize reaches
		// overlayWindow(), which locks that same mutex. Computing it here keeps
		// createOverlayWindow from re-locking a mutex we already hold.
		width, height := hudWindowSize(0)
		overlayWinMu.Lock()
		if overlayWin == nil {
			overlayWin = createOverlayWindow(width, height)
		}
		w := overlayWin
		overlayWinMu.Unlock()

		overlayCfg.mu.Lock()
		visible := overlayCfg.visible
		overlayCfg.mu.Unlock()
		if visible {
			w.ShowInactive()
		}
	})
}

// initOverlay wires the whole overlay subsystem up during app startup.
func initOverlay() {
	loadOverlayConfig()
	overlayHUD.setAvatarOf(overlayAvatarFor)
	overlayCfg.mu.Lock()
	enabled := overlayCfg.enabled
	locked := overlayCfg.locked
	overlayCfg.mu.Unlock()
	// Keep the native HUD's drag handle in sync with the (locked) session state.
	overlayHUD.setLocked(locked)
	// Only pay for the overlay window when the feature was left enabled; every
	// other path goes through ensureOverlayWindow.
	if enabled {
		ensureOverlayWindow()
	}
	registerOverlayHotkeys()
	// "auto" shows the overlay while GOSpeak is not the active app. Activation
	// events cover macOS; the ticker covers Windows/Linux, where mygo fires no
	// activation event, and any focus change neither source reports.
	//
	// Cache the active state here (this runs on the main loop and IsActive is
	// safe) and refresh it on every activation change. The policy evaluator
	// then only reads the cache and never posts a blocking round-trip back to
	// the main loop, which is what made the settings page freeze the app.
	overlayCfg.mu.Lock()
	overlayCfg.appActive = mygo.App.IsActive()
	overlayCfg.mu.Unlock()
	mygo.App.OnDidBecomeActive(func() {
		overlayCfg.mu.Lock()
		overlayCfg.appActive = true
		overlayCfg.mu.Unlock()
		evaluateOverlayPolicy()
	})
	mygo.App.OnDidResignActive(func() {
		overlayCfg.mu.Lock()
		overlayCfg.appActive = false
		overlayCfg.mu.Unlock()
		evaluateOverlayPolicy()
	})
	startOverlayPolicyLoop()
	// Moving the overlay to a display of another resolution changes its zoom.
	mygo.Screen.OnDisplaysChanged(func() {
		if w := overlayWindow(); w != nil {
			overlayCfg.mu.Lock()
			n := len(overlayCfg.snap.Members)
			overlayCfg.mu.Unlock()
			width, height := hudWindowSize(n)
			w.SetContentSize(width, height)
			w.Invalidate()
		}
	})
}
