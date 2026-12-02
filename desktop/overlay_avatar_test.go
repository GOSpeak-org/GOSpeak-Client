package main

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func pngBytes(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 4, 4))
	for x := 0; x < 4; x++ {
		for y := 0; y < 4; y++ {
			img.Set(x, y, color.RGBA{R: 255, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	return buf.Bytes()
}

// allowEveryAvatar points a cache at a test server: the production allowlist
// (avatarURLAllowed) only trusts the page origin and the backend, and httptest
// servers are neither.
func allowEveryAvatar(string) bool { return true }

func TestAvatarCacheLoadsAndCaches(t *testing.T) {
	body := pngBytes(t)
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(body)
	}))
	defer srv.Close()

	c := newAvatarCache()
	c.allow = allowEveryAvatar
	url := srv.URL + "/a.png"

	done := make(chan struct{})
	c.get(url, func() { close(done) })
	<-done

	if hits.Load() != 1 {
		t.Fatalf("server hits = %d, want 1", hits.Load())
	}
	if bmp := c.lookup(url); bmp == nil {
		t.Fatal("avatar was not cached after a successful load")
	}

	c.get(url, func() {})
	if hits.Load() != 1 {
		t.Fatalf("server hits after cache hit = %d, want 1", hits.Load())
	}
}

func TestAvatarCacheFailureIsCached(t *testing.T) {
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		http.NotFound(w, r)
	}))
	defer srv.Close()

	c := newAvatarCache()
	c.allow = allowEveryAvatar
	url := srv.URL + "/missing.png"

	// A failed load calls no onLoaded, so wait for the failure to be recorded.
	c.get(url, func() {})
	deadline := time.Now().Add(3 * time.Second)
	for {
		c.mu.Lock()
		failed := c.failed[url]
		c.mu.Unlock()
		if failed {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("a failed avatar was never recorded as failed")
		}
		time.Sleep(10 * time.Millisecond)
	}

	c.get(url, func() {})
	if hits.Load() != 1 {
		t.Fatalf("server hits for a failed avatar = %d, want 1 (no retry)", hits.Load())
	}
	if bmp := c.lookup(url); bmp != nil {
		t.Fatal("a failed avatar was cached as a bitmap")
	}
}

func TestAvatarCacheEmptyURLIsSkipped(t *testing.T) {
	c := newAvatarCache()
	called := false
	c.get("", func() { called = true })
	if called {
		t.Fatal("an empty avatar URL triggered a load")
	}
}

func TestAvatarURLResolution(t *testing.T) {
	base := "http://127.0.0.1:1234"
	if got := resolveAvatarURL(base, "/uploads/a.png"); got != base+"/uploads/a.png" {
		t.Errorf("resolveAvatarURL relative = %q", got)
	}
	if got := resolveAvatarURL(base, "https://cdn.example.com/a.png"); got != "https://cdn.example.com/a.png" {
		t.Errorf("resolveAvatarURL absolute = %q", got)
	}
	if got := resolveAvatarURL(base, ""); got != "" {
		t.Errorf("resolveAvatarURL empty = %q, want empty", got)
	}
}

func TestAvatarCacheClear(t *testing.T) {
	c := newAvatarCache()
	c.failed["http://x/a.png"] = true
	c.clear()
	if len(c.failed) != 0 {
		t.Fatal("clear() did not empty the cache")
	}
}

func TestAvatarCacheClearInvalidatesInFlightFetch(t *testing.T) {
	body := pngBytes(t)
	release := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		<-release
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(body)
	}))
	defer srv.Close()

	c := newAvatarCache()
	c.allow = allowEveryAvatar
	url := srv.URL + "/a.png"
	c.get(url, func() {})
	c.clear() // server switch while the fetch is blocked in the handler
	close(release)
	c.wait() // the stale fetch has settled (and been discarded) by generation

	c.mu.Lock()
	_, cached := c.images[url]
	c.mu.Unlock()
	if cached {
		t.Fatal("a stale bitmap from the previous server was cached after clear()")
	}
}

// TestAvatarCacheRefusesUntrustedHost is the SSRF guard: a page-supplied
// absolute URL must not reach a host the desktop does not trust, even though
// the URL itself is a perfectly valid http URL.
func TestAvatarCacheRefusesUntrustedHost(t *testing.T) {
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(pngBytes(t))
	}))
	defer srv.Close()

	// No allow override: the production rule, with no page origin and no
	// configured backend, trusts nothing.
	c := newAvatarCache()
	url := srv.URL + "/a.png"
	var loaded atomic.Bool
	c.get(url, func() { loaded.Store(true) })
	c.wait()

	if hits.Load() != 0 {
		t.Fatalf("server hits for an untrusted avatar = %d, want 0", hits.Load())
	}
	if loaded.Load() {
		t.Fatal("an untrusted avatar called onLoaded")
	}
	if bmp := c.lookup(url); bmp != nil {
		t.Fatal("an untrusted avatar was cached")
	}
}

func TestAvatarCacheSkipsOversizedBody(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		// One byte past the cap: it must be dropped, not decoded as a picture.
		_, _ = w.Write(bytes.Repeat([]byte{0}, avatarFetchLimit+1))
	}))
	defer srv.Close()

	c := newAvatarCache()
	c.allow = allowEveryAvatar
	url := srv.URL + "/big.png"
	c.get(url, func() {})
	c.wait()

	if bmp := c.lookup(url); bmp != nil {
		t.Fatal("an oversized body was cached as a bitmap")
	}
}

func TestAvatarURLTrustedAllowsPageOriginBackendAndAllowlistedHosts(t *testing.T) {
	const pageBase = "http://127.0.0.1:47900"
	const backendBase = "https://gospeak.example.com"
	const extra = "cdn.example.com, r2.example.net"

	allowed := []string{
		pageBase + "/uploads/a.png",
		backendBase + "/uploads/a.png",
		"https://cdn.example.com/a.png",
		"https://r2.example.net/a.png",
	}
	for _, raw := range allowed {
		if !avatarURLTrusted(raw, pageBase, backendBase, extra) {
			t.Errorf("avatarURLTrusted(%q) = false, want true", raw)
		}
	}
}

func TestAvatarURLTrustedRejectsLoopbackAndPrivateTargets(t *testing.T) {
	const pageBase = "http://127.0.0.1:47900"
	const backendBase = "https://gospeak.example.com"
	const extra = "cdn.example.com"

	blocked := []string{
		"http://169.254.169.254/latest/meta-data/iam/security-credentials/", // cloud metadata
		"http://127.0.0.1:6379/",                  // another service on loopback
		"http://127.0.0.1:47901/a.png",            // sibling port next to the proxy
		"http://localhost:47900/a.png",            // a host spelling the trusted origin does not use
		"http://192.168.1.10/a.png",               // RFC1918
		"http://10.0.0.5/a.png",                   // RFC1918
		"http://[::1]:6379/a.png",                 // IPv6 loopback, wrong port
		"http://magic.internal/a.png",             // intranet DNS
		"https://cdn.example.com.evil.test/a.png", // suffix spoof of an allowlisted host
		"https://user:pass@cdn.example.com/a.png",
		"file:///etc/passwd",
		"gopher://example.com/",
		"",
	}
	for _, raw := range blocked {
		if avatarURLTrusted(raw, pageBase, backendBase, extra) {
			t.Errorf("avatarURLTrusted(%q) = true, want false", raw)
		}
	}
}

func TestAvatarURLTrustedFailsClosedWithoutTrustedOrigins(t *testing.T) {
	for _, raw := range []string{
		"http://127.0.0.1:47900/uploads/a.png",
		"https://cdn.example.com/a.png",
	} {
		if avatarURLTrusted(raw, "", "", "") {
			t.Errorf("avatarURLTrusted(%q) = true without any trusted origin", raw)
		}
	}
}

func TestAvatarHTTPClientRejectsRedirectOffTheAllowlist(t *testing.T) {
	client := newAvatarHTTPClient()
	if client.CheckRedirect == nil {
		t.Fatal("the avatar client follows redirects unchecked")
	}
	via := []*http.Request{{}}
	for _, target := range []string{
		"http://169.254.169.254/latest/meta-data/",
		"http://127.0.0.1:6379/",
	} {
		req := httptest.NewRequest(http.MethodGet, target, nil)
		if err := client.CheckRedirect(req, via); err == nil {
			t.Errorf("redirect to %q was allowed", target)
		}
	}
	if err := client.CheckRedirect(httptest.NewRequest(http.MethodGet, "http://x/a", nil), []*http.Request{{}, {}}); err == nil {
		t.Error("a redirect chain longer than the limit was allowed")
	}
}

func TestAvatarURLHostIsComparedLiterally(t *testing.T) {
	// 归一化后逐字比较：不会被 "127.0.0.1" 与 "2130706433" 这类不同写法绕过。
	if avatarURLTrusted("http://2130706433:47900/uploads/a.png", "http://127.0.0.1:47900", "", "") {
		t.Fatal("a decimal-encoded loopback address matched the loopback origin")
	}
	if !strings.HasPrefix(resolveAvatarURL("http://127.0.0.1:47900", "/uploads/a.png"), "http://127.0.0.1:47900") {
		t.Fatal("resolveAvatarURL no longer joins relative paths onto the page origin")
	}
}
