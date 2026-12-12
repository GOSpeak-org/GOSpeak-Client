package main

import (
	"encoding/json"
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/egoist/mygo"
)

// Overlay display policy.
//
//   - "manual": the overlay is only shown/hidden explicitly (hotkey, settings).
//   - "auto":   shown while the main window is connected to a voice room AND
//     GOSpeak is not the active app — you are in a game, a browser or anything
//     else and want to see who talks. The hotkey can still override the
//     decision until the underlying condition flips.
//   - "always": shown while connected, whether GOSpeak is active or not, for a
//     game on another display.
const (
	overlayPolicyManual = "manual"
	overlayPolicyAuto   = "auto"
	overlayPolicyAlways = "always"
)

// 默认全局快捷键：开箱即可显示/解锁覆盖层，无需先在设置里录制。
const (
	overlayDefaultHotkey     = "Ctrl+Shift+O"
	overlayDefaultLockHotkey = "Ctrl+Shift+L"
)

// OverlayConfig is the persisted, UI-facing overlay configuration. Keep the
// JSON tags in sync with OverlayConfig in packages/desktop/src/capabilities/overlay.ts.
type OverlayConfig struct {
	Enabled    bool    `json:"enabled"`
	Opacity    float64 `json:"opacity"`
	Hotkey     string  `json:"hotkey"`
	LockHotkey string  `json:"lockHotkey"`
	Policy     string  `json:"policy"`
	// ContentProtection keeps the overlay out of screenshots and screen
	// recordings (macOS and Windows; Linux has no implementation).
	ContentProtection bool `json:"contentProtection"`
	// Scale is the HUD zoom; 0 picks one from the display's resolution.
	Scale float64 `json:"scale"`
}

// overlayCfg holds the floating game-overlay window's configuration and the
// last relayed snapshot. The window itself lives in overlayWin (created on
// demand by ensureOverlayWindow, see below).
//
// 默认关闭：enabled=false 且窗口创建时 Hidden，只有用户在设置里开启（或策略
// 判定 + 已连接）后才会显示。窗口本身无边框、透明、无阴影、置顶、不占任务栏。
var overlayCfg = struct {
	enabled           bool
	opacity           float64
	hotkey            string
	lockHotkey        string
	policy            string
	contentProtection bool
	// scale is the user's HUD zoom override; 0 picks the display's.
	scale   float64
	visible bool
	locked  bool
	// appActive is a cached copy of mygo.App.IsActive(). It is written only
	// from the activation callbacks (main thread) and read from any goroutine.
	// Reading App.IsActive() per evaluation posts to the main loop and blocks
	// until it is drained; the policy loop and PushState call this often, so
	// that hop can stall the app. The callbacks cover every activation change.
	appActive bool
	// manualOverride is the hotkey's explicit show/hide in "auto" policy; it
	// wins over the computed decision until the computed decision flips.
	manualOverride *bool
	// lastAutoWant remembers the last computed auto decision to detect flips.
	lastAutoWant bool
	// currently registered accelerators ("" when none).
	registeredHotkey     string
	registeredLockHotkey string
	snap                 OverlaySnapshot
	mu                   sync.Mutex
}{
	enabled:    false,
	opacity:    1.0,
	hotkey:     overlayDefaultHotkey,
	lockHotkey: overlayDefaultLockHotkey,
	policy:     overlayPolicyAuto,
	locked:     true,
}

const overlayConfigFileName = "overlay-config.json"

// overlayConfigSaveDelay is how long configuration writes are coalesced.
//
// The settings UI drives opacity from a range input: every step of a drag calls
// Overlay.SetOpacity, and writing the JSON file synchronously on each of them
// means dozens of fsync-less-but-still-syscall-heavy writes per drag. A short
// quiet period collapses a drag into one write; flushOverlayConfig covers the
// case where the app quits before it fires.
const overlayConfigSaveDelay = 500 * time.Millisecond

var overlaySaveTimer struct {
	sync.Mutex
	t *time.Timer
}

// scheduleOverlayConfigSave persists the configuration after a quiet period,
// coalescing bursts of changes into a single write.
func scheduleOverlayConfigSave() {
	overlaySaveTimer.Lock()
	defer overlaySaveTimer.Unlock()
	if overlaySaveTimer.t != nil {
		overlaySaveTimer.t.Stop()
	}
	overlaySaveTimer.t = time.AfterFunc(overlayConfigSaveDelay, func() {
		overlaySaveTimer.Lock()
		overlaySaveTimer.t = nil
		overlaySaveTimer.Unlock()
		writeOverlayConfig()
	})
}

// flushOverlayConfig writes a pending configuration immediately. Called on quit
// so a change made right before closing is not lost.
func flushOverlayConfig() {
	overlaySaveTimer.Lock()
	t := overlaySaveTimer.t
	overlaySaveTimer.t = nil
	overlaySaveTimer.Unlock()
	if t != nil && t.Stop() {
		writeOverlayConfig()
	}
}

// writeOverlayConfig persists the current configuration to the user-data dir.
// Callers may hold overlayCfg.mu; this function re-locks as needed.
func writeOverlayConfig() {
	overlayCfg.mu.Lock()
	cfg := OverlayConfig{
		Enabled:           overlayCfg.enabled,
		Opacity:           overlayCfg.opacity,
		Hotkey:            overlayCfg.hotkey,
		LockHotkey:        overlayCfg.lockHotkey,
		Policy:            overlayCfg.policy,
		Scale:             overlayCfg.scale,
		ContentProtection: overlayCfg.contentProtection,
	}
	overlayCfg.mu.Unlock()

	dir, err := mygo.App.Path(mygo.PathUserData)
	if err != nil {
		return
	}
	encoded, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return
	}
	if err := os.WriteFile(filepath.Join(dir, overlayConfigFileName), encoded, 0o644); err != nil {
		log.Printf("[GOSpeak] failed to save overlay config: %v", err)
	}
}

// loadOverlayConfig reads the persisted configuration (if any) into memory.
// Safe to call once during startup; failures are non-fatal.
func loadOverlayConfig() {
	dir, err := mygo.App.Path(mygo.PathUserData)
	if err != nil {
		return
	}
	data, err := os.ReadFile(filepath.Join(dir, overlayConfigFileName))
	if err != nil {
		return // no config yet: keep defaults (disabled, auto)
	}
	var cfg OverlayConfig
	if json.Unmarshal(data, &cfg) != nil {
		return
	}
	overlayCfg.mu.Lock()
	overlayCfg.enabled = cfg.Enabled
	if cfg.Opacity >= 0.05 && cfg.Opacity <= 1 {
		overlayCfg.opacity = cfg.Opacity
	}
	// 旧配置或用户尚未录制时为空：回退到默认组合键，设置页显示真实值而非
	// 灰色占位符，宿主也能立即注册可用的全局快捷键。
	if cfg.Hotkey != "" {
		overlayCfg.hotkey = cfg.Hotkey
	}
	if cfg.LockHotkey != "" {
		overlayCfg.lockHotkey = cfg.LockHotkey
	}
	overlayCfg.contentProtection = cfg.ContentProtection
	if cfg.Scale >= 0 && cfg.Scale <= 2 {
		overlayCfg.scale = cfg.Scale
	}
	if cfg.Policy == overlayPolicyManual || cfg.Policy == overlayPolicyAuto || cfg.Policy == overlayPolicyAlways {
		overlayCfg.policy = cfg.Policy
	}
	overlayCfg.mu.Unlock()
}
