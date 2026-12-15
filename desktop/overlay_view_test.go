package main

import (
	"fmt"
	"strings"
	"sync"
	"testing"

	"github.com/egoist/mygo/ui"
)

func testSnapshot(names ...string) OverlaySnapshot {
	members := make([]OverlayMember, 0, len(names))
	for _, n := range names {
		members = append(members, OverlayMember{Identity: n, Name: n})
	}
	return OverlaySnapshot{RoomName: "r", Members: members, Connected: true}
}

// stubDisplayWidth answers the display width for one test, so hudView never
// reaches mygo's Screen queries, which wait for the main loop a unit test has
// none of. Restoring per test keeps the global from leaking into its siblings.
func stubDisplayWidth(t *testing.T, width int) {
	t.Helper()
	previous := overlayDisplayWidth
	overlayDisplayWidth = func() int { return width }
	t.Cleanup(func() { overlayDisplayWidth = previous })
}

func newHUD(t *testing.T, snap OverlaySnapshot, speaking []string) *hudState {
	t.Helper()
	stubDisplayWidth(t, 1920)
	s := &hudState{
		speaking: map[string]bool{},
		avatarOf: func(string) *ui.Bitmap { return nil },
		locked:   true,
	}
	snap.SpeakingIdentities = speaking
	s.setState(snap)
	return s
}

func TestHUDShowsMemberNames(t *testing.T) {
	s := newHUD(t, testSnapshot("阿伟", "小林", "Kate"), nil)
	tt := ui.NewTester(hudView(s), hudWidth, hudHeight(3))
	for _, want := range []string{"阿伟", "小林", "Kate"} {
		if !tt.HasText(want) {
			t.Errorf("HUD does not show %q; Texts() = %v", want, tt.Texts())
		}
	}
}

func TestHUDHeaderShowsRoomAndCount(t *testing.T) {
	snap := testSnapshot("阿伟", "小林", "Kate")
	snap.RoomName = "开黑小队"
	s := newHUD(t, snap, nil)
	tt := ui.NewTester(hudView(s), hudWidth, hudHeight(3))
	for _, want := range []string{"GOSPEAK", "开黑小队", "3 人"} {
		if !tt.HasText(want) {
			t.Errorf("HUD header does not show %q; Texts() = %v", want, tt.Texts())
		}
	}
}

func TestHUDHeaderFallsBackWithoutRoomName(t *testing.T) {
	snap := testSnapshot("阿伟")
	snap.RoomName = ""
	s := newHUD(t, snap, nil)
	tt := ui.NewTester(hudView(s), hudWidth, hudHeight(1))
	if !tt.HasText("语音房间") {
		t.Errorf("HUD header does not fall back to 语音房间; Texts() = %v", tt.Texts())
	}
}

func TestHUDStateCarriesRoomAndConnection(t *testing.T) {
	snap := testSnapshot("阿伟")
	snap.RoomName = "开黑小队"
	snap.Connected = false
	s := newHUD(t, snap, nil)
	got := s.snapshot()
	if got.roomName != "开黑小队" || got.connected {
		t.Fatalf("snapshot room/connected = %q/%v, want 开黑小队/false", got.roomName, got.connected)
	}
}

func TestHUDEmptyDrawsNothing(t *testing.T) {
	s := newHUD(t, testSnapshot(), nil)
	tt := ui.NewTester(hudView(s), hudWidth, hudHeight(0))
	if got := tt.Texts(); len(got) != 0 {
		t.Fatalf("Texts() = %v, want none for an empty room", got)
	}
}

func TestHUDSpeakingComesFirst(t *testing.T) {
	s := newHUD(t, testSnapshot("阿伟", "小林", "Kate"), []string{"Kate"})
	tt := ui.NewTester(hudView(s), hudWidth, hudHeight(3))
	texts := tt.Texts()
	kate, awei := -1, -1
	for i, txt := range texts {
		switch txt {
		case "Kate":
			kate = i
		case "阿伟":
			awei = i
		}
	}
	if kate < 0 || awei < 0 {
		t.Fatalf("Texts() = %v, want Kate and 阿伟", texts)
	}
	if kate > awei {
		t.Fatalf("Texts() = %v, want the speaking Kate before 阿伟", texts)
	}
}

func TestHUDCapsRowsWithOverflow(t *testing.T) {
	names := make([]string, 15)
	for i := range names {
		names[i] = fmt.Sprintf("成员%02d", i+1)
	}
	s := newHUD(t, testSnapshot(names...), nil)
	tt := ui.NewTester(hudView(s), hudWidth, hudHeight(15))
	if !tt.HasText("另有 4 人") {
		t.Errorf("HUD does not show the overflow row for 15 members; Texts() = %v", tt.Texts())
	}
	if tt.HasText("成员15") {
		t.Errorf("HUD shows the 15th member instead of the overflow row; Texts() = %v", tt.Texts())
	}
}

func TestHUDHeight(t *testing.T) {
	cases := []struct{ n, want int }{
		{0, 50}, {1, 78}, {3, 134}, {12, 386}, {15, 386},
	}
	for _, c := range cases {
		if got := hudHeight(c.n); got != c.want {
			t.Errorf("hudHeight(%d) = %d, want %d", c.n, got, c.want)
		}
	}
}

func TestHUDThemeShadows(t *testing.T) {
	s := newHUD(t, testSnapshot("阿伟"), nil)
	tt := ui.NewTester(hudView(s), hudWidth, hudHeight(1))
	if !tt.HasText("阿伟") {
		t.Fatal("dark frame does not show the member")
	}
	tt.SetDark(false)
	if !tt.HasText("阿伟") {
		t.Fatal("light frame does not show the member")
	}
}

func TestHUDLongNameStaysInRow(t *testing.T) {
	long := strings.Repeat("长", 30)
	s := newHUD(t, testSnapshot(long, "阿伟"), nil)
	tt := ui.NewTester(hudView(s), hudWidth, hudHeight(2))
	r, ok := tt.Find(long)
	if !ok {
		t.Fatal("HUD does not show the long name")
	}
	if r.X+r.W > hudWidth {
		t.Fatalf("long name runs past the HUD edge: x=%v w=%v, hudWidth=%d", r.X, r.W, hudWidth)
	}
}

func TestHUDDragStateFollowsLock(t *testing.T) {
	s := newHUD(t, testSnapshot("阿伟"), nil)
	if !s.snapshot().locked {
		t.Fatal("HUD must start locked (no drag handle)")
	}
	s.setLocked(false)
	if s.snapshot().locked {
		t.Fatal("unlocking must expose the drag handle to the renderer")
	}
	// Both lock states must render without panicking (the root is a drag handle
	// only when unlocked).
	for _, locked := range []bool{true, false} {
		s.setLocked(locked)
		tt := ui.NewTester(hudView(s), hudWidth, hudHeight(1))
		if !tt.HasText("阿伟") {
			t.Fatalf("locked=%v: HUD does not render the member", locked)
		}
	}
}

func TestHUDSetStateIsConcurrentSafe(t *testing.T) {
	s := newHUD(t, testSnapshot(), nil)
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(2)
		go func() {
			defer wg.Done()
			s.setState(OverlaySnapshot{
				Members:            testSnapshot("阿伟", "小林").Members,
				SpeakingIdentities: []string{"阿伟"},
				Connected:          true,
			})
		}()
		go func() {
			defer wg.Done()
			_ = s.snapshot()
			_ = ui.NewTester(hudView(s), hudWidth, hudHeight(2)).Texts()
		}()
	}
	wg.Wait()
	if got := len(s.snapshot().members); got != 2 {
		t.Fatalf("members = %d, want 2", got)
	}
}
