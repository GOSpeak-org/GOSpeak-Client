package main

import (
	"context"
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestParseTokenColor(t *testing.T) {
	cases := []struct {
		in   string
		want ui.Color
		ok   bool
	}{
		{"#000", ui.Hex("#000000"), true},
		{"#fff", ui.Hex("#ffffff"), true},
		{"#1e1e1e", ui.Hex("#1e1e1e"), true},
		{"#11223344", ui.Hex("#11223344"), true},
		{"  #abcdef  ", ui.Hex("#abcdef"), true},
		{"rgb(1,2,3)", ui.Color{}, false},
		{"oklch(0.5 0.1 200)", ui.Color{}, false},
		{"", ui.Color{}, false},
		{"#12345", ui.Color{}, false},
		{"#gggggg", ui.Color{}, false},
	}
	for _, c := range cases {
		got, ok := parseTokenColor(c.in)
		if ok != c.ok {
			t.Fatalf("parseTokenColor(%q) ok = %v, want %v", c.in, ok, c.ok)
		}
		if ok && got != c.want {
			t.Errorf("parseTokenColor(%q) = %+v, want %+v", c.in, got, c.want)
		}
	}
}

// useTokens installs a palette for one test and restores the previous one.
func useTokens(t *testing.T, tokens ThemeTokens) {
	t.Helper()
	themeState.mu.Lock()
	prevTokens, prevSet := themeState.tokens, themeState.set
	themeState.tokens, themeState.set, themeState.theme = tokens, true, nil
	themeState.mu.Unlock()
	t.Cleanup(func() {
		themeState.mu.Lock()
		themeState.tokens, themeState.set, themeState.theme = prevTokens, prevSet, nil
		themeState.mu.Unlock()
	})
}

func TestNativeThemeAppliesPushedTokens(t *testing.T) {
	useTokens(t, ThemeTokens{
		Dark:         true,
		Surface:      "#101010",
		SurfaceHover: "#202020",
		Border:       "#303030",
		Text:         "#f0f0f0",
		TextMuted:    "#909090",
		Accent:       "#4455ff",
		AccentText:   "#ffffff",
		Danger:       "#ff4444",
		Radius:       10,
		Spacing:      5,
	})
	theme := nativeTheme()
	if !theme.Dark {
		t.Error("theme.Dark = false, want true")
	}
	if theme.Surface != ui.Hex("#101010") {
		t.Errorf("Surface = %+v, want #101010", theme.Surface)
	}
	if theme.SurfaceHover != ui.Hex("#202020") {
		t.Errorf("SurfaceHover = %+v, want #202020", theme.SurfaceHover)
	}
	if theme.TextMuted != ui.Hex("#909090") {
		t.Errorf("TextMuted = %+v, want #909090", theme.TextMuted)
	}
	if theme.Accent != ui.Hex("#4455ff") {
		t.Errorf("Accent = %+v, want #4455ff", theme.Accent)
	}
	if theme.Radius != 10 || theme.Spacing != 5 {
		t.Errorf("metrics = %v/%v, want 10/5", theme.Radius, theme.Spacing)
	}
}

func TestNativeThemeKeepsBaseForMissingTokens(t *testing.T) {
	useTokens(t, ThemeTokens{Dark: false, Text: "#123456"})
	base := ui.LightTheme()
	theme := nativeTheme()
	if theme.Text != ui.Hex("#123456") {
		t.Errorf("Text = %+v, want the pushed #123456", theme.Text)
	}
	// Empty fields keep the built-in value instead of turning black.
	if theme.Accent != base.Accent {
		t.Errorf("Accent = %+v, want the base %+v", theme.Accent, base.Accent)
	}
	if theme.Surface != base.Surface {
		t.Errorf("Surface = %+v, want the base %+v", theme.Surface, base.Surface)
	}
	if theme.Radius != base.Radius || theme.Spacing != base.Spacing {
		t.Errorf("metrics = %v/%v, want the base %v/%v", theme.Radius, theme.Spacing, base.Radius, base.Spacing)
	}
}

func TestNativeThemeWithoutTokensIsTheSystemTheme(t *testing.T) {
	themeState.mu.Lock()
	prevTokens, prevSet := themeState.tokens, themeState.set
	themeState.tokens, themeState.set, themeState.theme = ThemeTokens{}, false, nil
	themeState.mu.Unlock()
	t.Cleanup(func() {
		themeState.mu.Lock()
		themeState.tokens, themeState.set, themeState.theme = prevTokens, prevSet, nil
		themeState.mu.Unlock()
	})

	theme := nativeTheme()
	base := ui.LightTheme()
	if theme.Background != base.Background || theme.Surface != base.Surface {
		t.Error("nativeTheme without tokens should be the built-in light theme")
	}
}

func TestSetTokensInvalidatesTheCachedTheme(t *testing.T) {
	prev := themeState.tokens
	t.Cleanup(func() {
		(AppTheme{}).SetTokens(context.Background(), prev)
	})

	(AppTheme{}).SetTokens(context.Background(), ThemeTokens{Dark: false, Surface: "#111111"})
	first := nativeTheme()
	if first.Surface != ui.Hex("#111111") {
		t.Fatalf("Surface = %+v, want #111111", first.Surface)
	}
	// The theme is cached: the same palette reuses the same value.
	if nativeTheme() != first {
		t.Error("nativeTheme() rebuilt a theme for unchanged tokens")
	}

	// New tokens drop the cache instead of leaving the old theme on screen.
	(AppTheme{}).SetTokens(context.Background(), ThemeTokens{Dark: true, Surface: "#222222"})
	second := nativeTheme()
	if second == first {
		t.Fatal("SetTokens kept the cached theme")
	}
	if second.Surface != ui.Hex("#222222") || !second.Dark {
		t.Errorf("second theme = %+v, want #222222 dark", second)
	}
}

func TestTrayVoiceStateRoundTrip(t *testing.T) {
	prev := currentTrayVoiceState()
	t.Cleanup(func() {
		trayVoice.mu.Lock()
		trayVoice.state = prev
		trayVoice.mu.Unlock()
	})

	want := TrayVoiceState{
		Connected:    true,
		RoomName:     "开黑房",
		InputMuted:   true,
		OutputVolume: 55,
	}
	(Tray{}).SetVoiceState(context.Background(), want)
	if got := currentTrayVoiceState(); got != want {
		t.Errorf("SetVoiceState did not store the state: %+v", got)
	}

}
