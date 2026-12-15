package main

import (
	"fmt"
	"sort"
	"strings"
	"sync"

	"github.com/egoist/mygo/ui"
)

// HUD layout, in content DIPs. The HUD is typographic only (no card behind
// it): a small letter-spaced eyebrow names the app and counts the members, a
// room title sits below it, then one two-column row per member — name on the
// left, mic state in a right-aligned value column — in the spirit of the
// NVIDIA App statistics overlay.
const (
	hudWidth      = 240
	hudPadding    = 6
	hudRowHeight  = 28
	hudMaxRows    = 12
	hudAvatar     = 20
	hudGap        = 8
	hudIconSize   = 13
	hudRailWidth  = 2
	hudEyebrow    = 12
	hudTitle      = 18
	hudHeaderGap  = 2
	hudHeaderRule = 6
	// hudHalo is the width of the outline that keeps HUD text readable over a
	// game (see hudText); it is drawn under the fill, so half of it shows.
	hudHalo = 1.5
)

// hudHeaderHeight is the header block: the eyebrow over the room title, then
// the space that separates it from the member rows.
const hudHeaderHeight = hudEyebrow + hudHeaderGap + hudTitle + hudHeaderRule

var micIcon = ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/></svg>`))

var micOffIcon = ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" x2="22" y1="2" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M12 19v3"/></svg>`))

// hudState is what the overlay HUD draws. PushState writes it from an IPC
// goroutine while the ui render frame reads it, so every access goes through mu
// and a frame draws from an immutable hudSnapshot, never the live fields.
type hudState struct {
	mu        sync.RWMutex
	members   []OverlayMember
	speaking  map[string]bool
	avatarOf  func(identity string) *ui.Bitmap
	locked    bool
	roomName  string
	connected bool
}

// hudSnapshot is one immutable frame of HUD state. Writers publish fresh
// slices and maps (never mutate published ones), so a snapshot stays valid
// after its read lock is released.
type hudSnapshot struct {
	members   []OverlayMember
	speaking  map[string]bool
	avatarOf  func(identity string) *ui.Bitmap
	locked    bool
	roomName  string
	connected bool
}

func (s *hudState) snapshot() hudSnapshot {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return hudSnapshot{
		members:   s.members,
		speaking:  s.speaking,
		avatarOf:  s.avatarOf,
		locked:    s.locked,
		roomName:  s.roomName,
		connected: s.connected,
	}
}

// setState publishes a new snapshot. It copies the member list and builds its
// own speaking set so a published snapshot is never mutated by a later write
// or by the caller.
func (s *hudState) setState(snapshot OverlaySnapshot) {
	ms := make([]OverlayMember, len(snapshot.Members))
	copy(ms, snapshot.Members)
	sp := make(map[string]bool, len(snapshot.SpeakingIdentities))
	for _, id := range snapshot.SpeakingIdentities {
		sp[id] = true
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.members = ms
	s.speaking = sp
	s.roomName = snapshot.RoomName
	s.connected = snapshot.Connected
}

func (s *hudState) setAvatarOf(f func(string) *ui.Bitmap) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.avatarOf = f
}

func (s *hudState) setLocked(v bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.locked = v
}

// hudHeight returns the window height in content DIPs for n members: the
// padding, the header block and one row each, capped at hudMaxRows (the last
// of which shows the overflow count).
func hudHeight(n int) int {
	if n > hudMaxRows {
		n = hudMaxRows
	}
	return hudPadding*2 + hudHeaderHeight + n*hudRowHeight
}

// orderMembers puts the members speaking first, keeping the rest in order, so
// that who talks is seen at a glance.
func orderMembers(members []OverlayMember, speaking map[string]bool) []OverlayMember {
	out := make([]OverlayMember, len(members))
	copy(out, members)
	sort.SliceStable(out, func(i, j int) bool {
		return speaking[out[i].Identity] && !speaking[out[j].Identity]
	})
	return out
}

// hudShadow is the text shadow that keeps the text-only HUD readable over a
// game: the opposite of the theme's text direction, so white text stays on a
// dark game and dark text on a light one.
func hudShadow(t *ui.Theme) ui.Color {
	if t.Dark {
		return ui.RGBA(0, 0, 0, 0.9)
	}
	return ui.RGBA(255, 255, 255, 0.9)
}

// hudText draws HUD text that stays readable on any game: a halo in the shadow
// colour (TextStroke) under a soft shadow of it, so the glyphs separate from a
// dark scene and from a light one alike. Without a card behind it, this halo is
// the whole of the HUD's contrast.
func hudText(c *ui.Context, s string, shadow ui.Color) ui.Element {
	return ui.Text(c, s).
		TextShadow(0, 1, 4, shadow).
		TextStroke(hudHalo, shadow)
}

// hudView draws the member list straight over the game: no card behind it, so
// every text carries a shadow in the opposite direction of the theme's text
// colour, which stays readable on a dark and on a light game alike. The
// typography follows the NVIDIA App statistics overlay: a small letter-spaced
// eyebrow, then two-column rows (name left, mic state right-aligned).
func hudView(s *hudState) func(*ui.Context) {
	return func(c *ui.Context) {
		snap := s.snapshot()
		// The HUD draws in the app's own palette (see apptheme.go), not the
		// system's: the same tokens the page resolved from theme.css.
		c.SetTheme(nativeTheme())
		t := c.Theme()
		c.SetZoom(float32(hudScale()))
		root := c.Root().Background(ui.Transparent)
		// Unlocked, the whole HUD is the drag handle that moves the frameless
		// window. Locked, SetIgnoreMouseEvents already passes the pointer to the
		// game, so leave the root inert.
		if !snap.locked {
			root.DragWindow()
		}
		if len(snap.members) == 0 {
			return
		}
		ordered := orderMembers(snap.members, snap.speaking)
		shown := ordered
		overflow := 0
		if len(shown) > hudMaxRows {
			overflow = len(shown) - (hudMaxRows - 1)
			shown = shown[:hudMaxRows-1]
		}
		shadow := hudShadow(t)
		ui.Column(c).Width(hudWidth).Padding(hudPadding).Children(func() {
			hudHeader(c, &snap, shadow)
			for _, m := range shown {
				hudRow(c, &snap, m, shadow)
			}
			if overflow > 0 {
				hudOverflow(c, overflow, shadow)
			}
		})
	}
}

// hudHeader names the room and the app in a small letter-spaced eyebrow (the
// NVIDIA statistics overlay's uppercase stat-label cue), with the connected
// dot, the room title and the member count.
func hudHeader(c *ui.Context, s *hudSnapshot, shadow ui.Color) {
	t := c.Theme()
	title := strings.TrimSpace(s.roomName)
	if title == "" {
		title = "语音房间"
	}
	ui.Column(c).Height(hudHeaderHeight).Gap(hudHeaderGap).Children(func() {
		ui.Row(c).Height(hudEyebrow).AlignItems(ui.Center).Gap(6).Children(func() {
			hudText(c, "GOSPEAK", shadow).
				FontSize(9).
				FontWeight(700).
				LetterSpacing(1.4).
				TextColor(t.Accent)
			hudText(c, fmt.Sprintf("%d 人", len(s.members)), shadow).
				FontSize(10).
				TextColor(t.TextMuted).
				Grow(1).
				TextAlign(ui.End)
		})
		ui.Row(c).Height(hudTitle).AlignItems(ui.Center).Gap(6).Children(func() {
			dot := ui.Box(c).Size(6, 6).Radius(3)
			if s.connected {
				dot.Background(t.Success)
			} else {
				dot.Background(t.TextMuted.Alpha(0.6))
			}
			hudText(c, title, shadow).
				FontSize(13).
				FontWeight(600).
				TextColor(t.Text).
				MaxWidth(hudWidth - hudPadding*2 - 6 - 6).
				NoWrap().
				Ellipsis("…")
		})
	})
}

func hudOverflow(c *ui.Context, overflow int, shadow ui.Color) {
	t := c.Theme()
	ui.Row(c).Height(hudRowHeight).AlignItems(ui.Center).Children(func() {
		hudText(c, fmt.Sprintf("另有 %d 人", overflow), shadow).
			FontSize(11).
			TextColor(t.TextMuted).
			Grow(1).
			NoWrap()
	})
}

func hudRow(c *ui.Context, s *hudSnapshot, m OverlayMember, shadow ui.Color) {
	t := c.Theme()
	speaking := s.speaking[m.Identity]
	nameColor := t.TextMuted
	if speaking {
		nameColor = t.Text
	}
	ui.Row(c).Height(hudRowHeight).Gap(hudGap).AlignItems(ui.Center).Children(func() {
		// The left rail is a fixed slot so the avatars line up whether or not
		// the speaking bar is drawn; it marks the one who talks in the accent.
		rail := ui.Box(c).Width(hudRailWidth).Height(hudRowHeight - 10).Radius(hudRailWidth)
		if speaking {
			rail.Background(t.Success)
		}
		hudAvatarView(c, s, m, speaking)
		txt := hudText(c, displayNameOf(m), shadow).
			FontSize(13).
			TextColor(nameColor).
			MaxWidth(hudWidth - hudPadding*2 - hudRailWidth - hudAvatar - hudIconSize - hudGap*3).
			Grow(1).
			NoWrap().
			Ellipsis("…")
		if speaking {
			txt.Bold()
		}
		hudMic(c, m, speaking)
	})
}

// hudMic is the right-aligned mic state of a row: the value column of the
// two-column list. A muted member shows the crossed-out mic; a speaking one
// highlights the mic in the success colour.
func hudMic(c *ui.Context, m OverlayMember, speaking bool) {
	t := c.Theme()
	icon := micIcon
	iconColor := t.TextMuted
	if m.IsMicMuted {
		icon = micOffIcon
	} else if speaking {
		iconColor = t.Success
	}
	ui.Icon(c, icon).Size(hudIconSize, hudIconSize).TextColor(iconColor)
}

func hudAvatarView(c *ui.Context, s *hudSnapshot, m OverlayMember, speaking bool) {
	t := c.Theme()
	box := ui.Box(c).Size(hudAvatar, hudAvatar)
	if speaking {
		box.Border(2, t.Success).Radius(hudAvatar / 2)
	}
	box.Children(func() {
		if s.avatarOf != nil {
			if bmp := s.avatarOf(m.Identity); bmp != nil {
				ui.Image(c, bmp).Size(hudAvatar, hudAvatar).Radius(hudAvatar / 2)
				return
			}
		}
		ui.Box(c).
			Size(hudAvatar, hudAvatar).
			Radius(hudAvatar / 2).
			Background(t.Accent).
			Center().
			Children(func() {
				ui.Text(c, initialOf(displayNameOf(m))).FontSize(11).TextColor(t.AccentText)
			})
	})
}

func displayNameOf(m OverlayMember) string {
	if m.DisplayName != "" {
		return m.DisplayName
	}
	if m.Name != "" {
		return m.Name
	}
	return m.Identity
}

func initialOf(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		return "?"
	}
	for _, r := range name {
		return strings.ToUpper(string(r))
	}
	return "?"
}
