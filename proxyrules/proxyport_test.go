package proxyrules

import "testing"

func TestProxyPortRanges(t *testing.T) {
	ranges := []struct {
		name        string
		first, last func() int
		wantFirst   int
		wantLast    int
	}{
		{"desktop", DesktopProxyPortFirst, DesktopProxyPortLast, 47000, 47099},
		{"mobile", MobileProxyPortFirst, MobileProxyPortLast, 47900, 47919},
	}
	for _, tc := range ranges {
		first, last := tc.first(), tc.last()
		if first != tc.wantFirst || last != tc.wantLast {
			t.Errorf("%s proxy port range = %d..%d, want %d..%d", tc.name, first, last, tc.wantFirst, tc.wantLast)
		}
		if first < 1024 {
			t.Errorf("%s proxy port first = %d, want a non-privileged port", tc.name, first)
		}
		if last >= 49152 {
			t.Errorf("%s proxy port last = %d, want below the ephemeral range (49152)", tc.name, last)
		}
		if last < first {
			t.Errorf("%s proxy port last %d < first %d", tc.name, last, first)
		}
	}
}
