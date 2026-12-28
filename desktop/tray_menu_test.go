package main

import (
	"testing"

	"github.com/egoist/mygo"
)

func trayMenuLabels(items []*mygo.MenuItem) []string {
	var labels []string
	for _, it := range items {
		if it.Type == mygo.MenuItemSeparator {
			labels = append(labels, "---")
			continue
		}
		labels = append(labels, it.Label)
	}
	return labels
}

func TestTrayContextMenuHasAllActions(t *testing.T) {
	labels := trayMenuLabels(trayContextMenu().Items())
	want := []string{
		"打开面板",
		"打开 GOSpeak",
		"隐藏到托盘",
		trayOverlayLockLabel(),
		"---",
		"退出 GOSpeak",
	}
	if len(labels) != len(want) {
		t.Fatalf("menu labels = %v, want %v", labels, want)
	}
	for i := range want {
		if labels[i] != want[i] {
			t.Fatalf("menu labels = %v, want %v", labels, want)
		}
	}
}

func TestTrayContextMenuReflectsOverlayLock(t *testing.T) {
	previous := (Overlay{}).GetLocked()
	t.Cleanup(func() {
		overlayCfg.mu.Lock()
		overlayCfg.locked = previous
		overlayCfg.mu.Unlock()
	})
	for _, locked := range []bool{false, true} {
		overlayCfg.mu.Lock()
		overlayCfg.locked = locked
		overlayCfg.mu.Unlock()
		labels := trayMenuLabels(trayContextMenu().Items())
		want := "锁定覆盖层位置"
		if locked {
			want = "解锁覆盖层位置"
		}
		found := false
		for _, l := range labels {
			if l == want {
				found = true
			}
		}
		if !found {
			t.Fatalf("locked=%v: menu labels %v missing %q", locked, labels, want)
		}
	}
}
