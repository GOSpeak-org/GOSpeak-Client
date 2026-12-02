package main

import (
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"gospeak/proxyrules"

	"github.com/egoist/mygo/ui"
)

const (
	avatarCacheLimit = 64
	avatarFetchLimit = 512 * 1024
	// avatarRedirectLimit bounds how far one avatar is chased; every hop is
	// re-checked against the same allowlist.
	avatarRedirectLimit = 2
	avatarFetchTimeout  = 5 * time.Second
	// avatarHostsEnv lists the extra origins the HUD may fetch avatars from: a
	// CDN (S3/R2) in front of /uploads, comma separated as bare host[:port]
	// entries (cdn.example.com, r2.example.net:8443 — the same form the worker
	// allowlist uses). Without it only the page's own origin and the configured
	// backend are reachable.
	avatarHostsEnv = "GOSPEAK_AVATAR_HOSTS"
)

// avatarCache keeps the decoded avatars the HUD shows, by URL. A failed load is
// remembered too, so a broken picture is not requested again on every state
// relay.
type avatarCache struct {
	mu         sync.Mutex
	images     map[string]*ui.Bitmap
	failed     map[string]bool
	loading    map[string]bool
	generation uint64
	client     *http.Client
	// allow decides whether a URL may be fetched at all. nil means the
	// production rule (avatarURLAllowed); tests replace it to point at their own
	// server.
	allow func(string) bool
	// wg tracks in-flight fetches so tests can wait for a generation-scoped
	// result to settle instead of racing the goroutine.
	wg sync.WaitGroup
}

func newAvatarCache() *avatarCache {
	return &avatarCache{
		images:  make(map[string]*ui.Bitmap),
		failed:  make(map[string]bool),
		loading: make(map[string]bool),
		client:  newAvatarHTTPClient(),
		allow:   avatarURLAllowed,
	}
}

// overlayAvatars is the cache the HUD reads. A server switch clears it: its
// URLs point at the previous server.
var overlayAvatars = newAvatarCache()

// resolveAvatarURL turns a member's avatar into a URL the host can fetch.
// Relative paths go through the same origin the page uses — the loopback proxy
// in release, the dev server in dev mode — which forwards /uploads to the
// backend, so the host never dials the backend directly. Absolute URLs (OAuth
// providers, a CDN) still have to pass avatarURLAllowed before the fetch.
func resolveAvatarURL(base, avatar string) string {
	avatar = strings.TrimSpace(avatar)
	if avatar == "" {
		return ""
	}
	if strings.HasPrefix(avatar, "http://") || strings.HasPrefix(avatar, "https://") {
		return avatar
	}
	base = strings.TrimRight(base, "/")
	if strings.HasPrefix(avatar, "/") {
		return base + avatar
	}
	return base + "/" + avatar
}

// avatarURLAllowed reports whether the host may fetch rawURL for the HUD.
//
// Avatars arrive from the page (Overlay.PushState), so a URL there is untrusted
// input: letting the host fetch it verbatim is an SSRF primitive (cloud
// metadata at 169.254.169.254, a service on the user's intranet, a loopback
// admin port). Fetching is therefore fail-closed: only the page's own origin
// and the configured backend — both of which the host already talks to — plus
// the origins listed in GOSPEAK_AVATAR_HOSTS may be reached.
func avatarURLAllowed(rawURL string) bool {
	return avatarURLTrusted(rawURL, appPageBase(), currentBaseURL(), os.Getenv(avatarHostsEnv))
}

// avatarURLTrusted is the pure rule behind avatarURLAllowed: it takes the
// trusted origins explicitly so it can be tested without the app globals. The
// shared proxyrules module normalizes host:port (default ports, IPv6 literals)
// and compares it, so "127.0.0.1:6379" never matches the loopback proxy origin
// "127.0.0.1:47900" just because both are loopback.
func avatarURLTrusted(rawURL, pageBase, backendBase, extraHosts string) bool {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || u.Host == "" {
		return false
	}
	// Credentials embedded in a page-supplied URL must never be sent.
	if u.User != nil {
		return false
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https":
	default:
		return false
	}
	if proxyrules.IsTrustedWorker(rawURL, pageBase, "") {
		return true
	}
	return proxyrules.IsTrustedWorker(rawURL, backendBase, extraHosts)
}

// avatarDirectTransport is what covers dev mode: the page is served by Vite
// there, so there is no loopback proxy to borrow a route from.
var avatarDirectTransport = newProxyRoundTripper()

// avatarTransport returns the route avatar fetches take. In release the page is
// served by the loopback proxy, so pictures borrow the backend's own transport
// (direct first, system proxy as fallback) instead of opening a parallel path
// that ignores both.
func avatarTransport() http.RoundTripper {
	if proxy := loopbackProxy; proxy != nil && proxy.transport != nil {
		return proxy.transport
	}
	return avatarDirectTransport
}

// avatarRoundTripper resolves the transport per request: the cache (and its
// client) is built at package init, before the loopback proxy is listening.
type avatarRoundTripper struct{}

func (avatarRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	return avatarTransport().RoundTrip(req)
}

// newAvatarHTTPClient returns the client every avatar fetch uses. It goes
// through the backend's proxy route (see avatarTransport) instead of dialing a
// page-supplied URL with a default client, and it re-checks each redirect: a
// trusted CDN that answers 302 with a metadata URL must not be followed.
func newAvatarHTTPClient() *http.Client {
	return &http.Client{
		Timeout:   avatarFetchTimeout,
		Transport: avatarRoundTripper{},
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= avatarRedirectLimit {
				return errors.New("avatar: too many redirects")
			}
			if !avatarURLAllowed(req.URL.String()) {
				return errors.New("avatar: redirect target is not a trusted origin")
			}
			return nil
		},
	}
}

func (c *avatarCache) lookup(url string) *ui.Bitmap {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.images[url]
}

// wait blocks until every fetch started before it returns has settled. Tests
// and shutdown use it; the HUD never calls it (fetches stay non-blocking).
func (c *avatarCache) wait() { c.wg.Wait() }

// clear forgets every avatar, as a switch of the server they came from. The
// generation bump makes in-flight fetches from the old server discard their
// result instead of writing a stale bitmap into the fresh cache.
func (c *avatarCache) clear() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.generation++
	c.images = make(map[string]*ui.Bitmap)
	c.failed = make(map[string]bool)
	c.loading = make(map[string]bool)
}

// get starts loading url unless it is cached, failed or already loading, and
// calls onLoaded once a bitmap arrives. It never blocks: the fetch runs in a
// goroutine and the caller redraws when it lands.
func (c *avatarCache) get(url string, onLoaded func()) {
	if url == "" {
		return
	}
	c.mu.Lock()
	if _, ok := c.images[url]; ok {
		c.mu.Unlock()
		return
	}
	if c.failed[url] || c.loading[url] {
		c.mu.Unlock()
		return
	}
	c.loading[url] = true
	generation := c.generation
	c.wg.Add(1)
	c.mu.Unlock()

	go func() {
		defer c.wg.Done()
		bmp := c.fetch(url)
		c.mu.Lock()
		if generation != c.generation {
			c.mu.Unlock()
			return // server switched while this fetch was in flight
		}
		delete(c.loading, url)
		if bmp == nil {
			c.failed[url] = true
			c.mu.Unlock()
			return
		}
		if len(c.images) >= avatarCacheLimit {
			c.images = make(map[string]*ui.Bitmap)
		}
		c.images[url] = bmp
		c.mu.Unlock()
		if onLoaded != nil {
			onLoaded()
		}
	}()
}

func (c *avatarCache) fetch(url string) *ui.Bitmap {
	allow := c.allow
	if allow == nil {
		allow = avatarURLAllowed
	}
	if !allow(url) {
		return nil
	}
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil
	}
	req.Header.Set("Accept", "image/*")
	resp, err := c.client.Do(req)
	if err != nil {
		return nil
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil
	}
	// One byte past the limit tells a truncated picture from an oversized one:
	// a partial image must not be decoded and shown.
	data, err := io.ReadAll(io.LimitReader(resp.Body, avatarFetchLimit+1))
	if err != nil || len(data) > avatarFetchLimit {
		return nil
	}
	bmp, err := ui.DecodeBitmap(data)
	if err != nil {
		return nil
	}
	return bmp
}
