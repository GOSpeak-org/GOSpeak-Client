package main

import (
	"context"
	"strconv"
	"strings"
	"sync"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

// ThemeTokens is the color and metric palette the web frontend resolves from
// packages/components/src/theme.css and pushes to the host, so that native UI
// (the tray panel, the overlay HUD) draws in the same colors as the page.
//
// It is a pure transport type: the single source of truth stays theme.css, and
// the frontend reads the real computed values (see web/src/lib/themeTokens.ts)
// instead of keeping a second copy of the palette. Every color field is a CSS
// color string (#rgb/#rrggbb/#rrggbbaa) the page resolved; empty keeps the
// current value.
//
// Keep the JSON tags in sync with ThemeTokens in
// packages/desktop/src/capabilities/theme.ts.
type ThemeTokens struct {
	Dark bool `json:"dark"`

	Background     string `json:"background"`
	Surface        string `json:"surface"`
	SurfaceHover   string `json:"surfaceHover"`
	SurfacePressed string `json:"surfacePressed"`
	Border         string `json:"border"`
	Text           string `json:"text"`
	TextMuted      string `json:"textMuted"`
	Accent         string `json:"accent"`
	AccentHover    string `json:"accentHover"`
	AccentPressed  string `json:"accentPressed"`
	AccentText     string `json:"accentText"`
	Danger         string `json:"danger"`
	Success        string `json:"success"`
	Warning        string `json:"warning"`

	// Radius and Spacing are DIPs; 0 keeps the current value.
	Radius  float64 `json:"radius"`
	Spacing float64 `json:"spacing"`
}

// AppTheme exposes the shared native palette to the embedded web frontend. The
// page is its only writer: the host never invents colors of its own.
type AppTheme struct{}

// themeState holds the palette every native surface draws with. It starts from
// MyGo's built-in light/dark themes, so a host that never receives tokens (a
// page that failed to load) still draws something sane.
var themeState = struct {
	mu     sync.RWMutex
	tokens ThemeTokens
	set    bool
	// theme caches the ui theme built from tokens, dropped whenever they change.
	theme *ui.Theme
}{}

// SetTokens receives the palette resolved from the page's theme.css. The web
// frontend calls it whenever the theme changes.
func (AppTheme) SetTokens(ctx context.Context, tokens ThemeTokens) {
	themeState.mu.Lock()
	themeState.tokens = tokens
	themeState.set = true
	themeState.theme = nil
	themeState.mu.Unlock()
	// Every native surface redraws with the new palette.
	refreshNativeThemes()
}

// nativeTheme returns the ui theme native surfaces draw with. It is built once
// per palette and cached: a view calls it every frame, and building one per
// frame would allocate a theme for nothing.
func nativeTheme() *ui.Theme {
	themeState.mu.RLock()
	cached, tokens := themeState.theme, themeState.tokens
	themeState.mu.RUnlock()
	if cached != nil {
		return cached
	}

	t := buildNativeTheme(tokens)
	themeState.mu.Lock()
	themeState.theme = t
	themeState.mu.Unlock()
	return t
}

// buildNativeTheme makes MyGo's light or dark base, overridden by the tokens the
// page pushed.
func buildNativeTheme(tokens ThemeTokens) *ui.Theme {
	themeState.mu.RLock()
	set := themeState.set
	themeState.mu.RUnlock()

	var t *ui.Theme
	if tokens.Dark {
		t = ui.DarkTheme()
	} else {
		t = ui.LightTheme()
	}
	if !set {
		return t
	}
	apply := func(dst *ui.Color, v string) {
		if c, ok := parseTokenColor(v); ok {
			*dst = c
		}
	}
	apply(&t.Background, tokens.Background)
	apply(&t.Surface, tokens.Surface)
	apply(&t.SurfaceHover, tokens.SurfaceHover)
	apply(&t.SurfacePressed, tokens.SurfacePressed)
	apply(&t.Border, tokens.Border)
	apply(&t.Text, tokens.Text)
	apply(&t.TextMuted, tokens.TextMuted)
	apply(&t.Accent, tokens.Accent)
	apply(&t.AccentHover, tokens.AccentHover)
	apply(&t.AccentPressed, tokens.AccentPressed)
	apply(&t.AccentText, tokens.AccentText)
	apply(&t.Danger, tokens.Danger)
	apply(&t.Success, tokens.Success)
	apply(&t.Warning, tokens.Warning)
	if tokens.Radius > 0 {
		t.Radius = float32(tokens.Radius)
	}
	if tokens.Spacing > 0 {
		t.Spacing = float32(tokens.Spacing)
	}
	t.Dark = tokens.Dark
	return t
}

// parseTokenColor parses "#rgb", "#rgba", "#rrggbb" or "#rrggbbaa"; anything
// else leaves the base theme's color in place.
func parseTokenColor(v string) (ui.Color, bool) {
	v = strings.TrimSpace(v)
	hex, ok := strings.CutPrefix(v, "#")
	if !ok {
		return ui.Color{}, false
	}
	switch len(hex) {
	case 3, 4, 6, 8:
	default:
		return ui.Color{}, false
	}
	if _, err := strconv.ParseUint(hex, 16, 32); err != nil {
		return ui.Color{}, false
	}
	return ui.Hex(v), true
}

// refreshNativeThemes redraws every native surface that draws with the shared
// palette. Windows are main-thread only, so it hops there; WhenReady posts
// without waiting, which keeps this safe from an IPC goroutine and before the
// app is running (unit tests included).
func refreshNativeThemes() {
	mygo.App.WhenReady(func() {
		if w := overlayWindow(); w != nil {
			w.Invalidate()
		}
		invalidateTrayPanel()
		syncNativeWindowButtons()
	})
}
