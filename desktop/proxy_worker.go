package main

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"gospeak/proxyrules"
)

// startProxyServer listens on the persisted loopback port (see proxyport.go)
// and returns the server plus its "http://127.0.0.1:<port>" base URL.
func startProxyServer() (*proxyServer, string, error) {
	sub, err := fs.Sub(embeddedDist, "webui/dist")
	if err != nil {
		return nil, "", fmt.Errorf("open embedded dist: %w", err)
	}

	s := &proxyServer{
		dist:        sub,
		assets:      newAssetCache(),
		workerProxy: map[string]*httputil.ReverseProxy{},
		workerHosts: &workerHostAllowlist{},
	}
	// 直连优先，直连在请求发出前就失败（DNS / 拨号 / TLS 握手）才切系统代理；
	// 切换后粘住一段时间，直连探测恢复再切回（见 proxyroute.go）。
	sysProxy := newSystemProxy()
	s.transport = newUpstreamRouter(
		func() *url.URL {
			s.mu.RLock()
			defer s.mu.RUnlock()
			return s.target
		},
		newProxyRoundTripper(),
		newProxyRoundTripperWith(sysProxy.hook()),
		sysProxy,
	)
	// The only hosts /wsworker may reach: whatever the trusted backend handed
	// out (ws-endpoint) plus the host of the server the user configured. Both
	// are normalized host:port so the allowlist pins the port as well.
	s.allowedWorkerHosts = s.trustedWorkerHosts
	s.mainProxy = &httputil.ReverseProxy{
		Director:       s.directMain,
		ModifyResponse: s.modifyMainResponse,
		Transport:      s.transport,
		ErrorHandler:   s.proxyErrorHandler,
	}

	listener, port, err := listenLoopback(proxyPortDir())
	if err != nil {
		return nil, "", err
	}
	s.port = port
	s.listener = listener
	s.srv = &http.Server{
		Handler:           s.handler(),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	go func(srv *http.Server) {
		_ = srv.Serve(listener)
	}(s.srv)
	// Pre-compress the frontend while the window is still being created, so the
	// first page load never waits on gzip. With build-time .gz sidecars (the
	// packaged app) this only warms the in-memory cache.
	go func() {
		s.assets.warm(s.dist)
		startupMark("asset cache warm")
	}()
	return s, fmt.Sprintf("http://127.0.0.1:%d", port), nil
}

// trustedWorkerHosts is the default allowedWorkerHosts: the hosts the trusted
// backend advertised via ws-endpoint plus the configured base URL host.
func (s *proxyServer) trustedWorkerHosts() []string {
	hosts := s.workerHosts.list()
	s.mu.RLock()
	t := s.target
	s.mu.RUnlock()
	if t != nil {
		if hp, err := proxyrules.NormalizedHostPort(t.Scheme, t.Host); err == nil {
			hosts = append(hosts, hp)
		}
	}
	return hosts
}

// setProxyTarget points the proxy at a new backend base URL ("" = unset).
func (s *proxyServer) setProxyTarget(baseURL string) {
	s.mu.Lock()
	if strings.TrimSpace(baseURL) == "" {
		s.target = nil
		s.mu.Unlock()
		s.workerHosts.reset()
		return
	}
	u, err := url.Parse(strings.TrimSpace(baseURL))
	if err != nil || u.Host == "" {
		s.target = nil
		s.mu.Unlock()
		s.workerHosts.reset()
		return
	}
	s.target = u
	s.mu.Unlock()
	// Worker hosts were handed out by the previous backend; they must not stay
	// reachable after switching servers.
	s.workerHosts.reset()
}

func (s *proxyServer) directMain(req *http.Request) {
	s.mu.RLock()
	t := s.target
	s.mu.RUnlock()
	if t == nil {
		return // handled by handleProxied with a 503 before reaching here
	}
	// Tell the backend which origin the page actually uses (the loopback one),
	// so serverUrl comes back as ws://127.0.0.1:<port>/livekit and stays
	// same-origin instead of pointing the window straight at the remote host.
	// Overwritten unconditionally: the page is untrusted, and a client-supplied
	// value would let it steer the backend's serverUrl/cookie-scope decisions.
	proto := "http"
	if req.TLS != nil {
		proto = "https"
	}
	req.Header.Set("X-Forwarded-Host", req.Host)
	req.Header.Set("X-Forwarded-Proto", proto)
	req.URL.Scheme = t.Scheme
	req.URL.Host = t.Host
	req.Host = t.Host
	if t.Path != "" && t.Path != "/" {
		// Base URL may carry a path prefix; keep it in front.
		req.URL.Path = strings.TrimSuffix(t.Path, "/") + req.URL.Path
	}
}

// handleProxied forwards API/upload/RTC/WS traffic to the configured backend.
func (s *proxyServer) handleProxied(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	t := s.target
	s.mu.RUnlock()
	if t == nil {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusServiceUnavailable)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"code": 6001,
			"msg":  "server base url not configured",
			"data": nil,
		})
		return
	}
	s.mainProxy.ServeHTTP(w, r)
}

// handleWorker forwards a WebSocket connection to the node given via the
// "target" query parameter (an absolute ws/wss URL returned by ws-endpoint).
//
// The target is client-supplied, so it is only honoured when its host:port was
// handed out by the trusted backend (see allowedWorkerHosts) and the upgrade
// originates from the loopback origin. Without that, any local page could use
// this route to reach loopback services and the cloud metadata endpoint.
func (s *proxyServer) handleWorker(w http.ResponseWriter, r *http.Request) {
	if !loopbackOriginAllowed(r) {
		http.Error(w, "cross-origin upgrade rejected", http.StatusForbidden)
		return
	}
	raw := r.URL.Query().Get("target")
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.User != nil {
		http.Error(w, "invalid target", http.StatusBadRequest)
		return
	}
	// Normalize to http(s) for ReverseProxy (it handles the WS upgrade).
	switch u.Scheme {
	case "ws":
		u.Scheme = "http"
	case "wss":
		u.Scheme = "https"
	case "http", "https":
	default:
		http.Error(w, "unsupported scheme", http.StatusBadRequest)
		return
	}
	if !s.workerHostAllowed(u.Scheme, u.Host) {
		http.Error(w, "target host not allowed", http.StatusForbidden)
		return
	}
	// The target's own query belongs to the remote handshake (a worker may
	// authenticate by query token), so it is kept; the inbound "target"
	// parameter is dropped so it never leaks the backend topology downstream.
	inbound := r.URL.Query()
	inbound.Del("target")
	for k, vs := range u.Query() {
		for _, v := range vs {
			inbound.Add(k, v)
		}
	}
	r.URL.RawQuery = inbound.Encode()

	proxy := s.workerFor(u)
	proxy.ServeHTTP(w, r)
}

// loopbackOriginAllowed rejects a cross-origin WebSocket upgrade. Browsers
// always send Origin; non-browser clients that omit it are left to the host
// allowlist.
func loopbackOriginAllowed(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}
	if !strings.EqualFold(u.Host, r.Host) {
		return false
	}
	want := "http"
	if r.TLS != nil {
		want = "https"
	}
	return strings.EqualFold(u.Scheme, want)
}

// workerHostAllowed asks the shared rule whether the target's host:port is
// trusted. The allowlist is the injected one (advertised worker hosts plus the
// configured base URL host); the configured base URL is handed to the shared
// rule as its own channel too, so the overlap is idempotent. Entries are
// normalized host:port pairs, so an allowed host on one port does not open
// every other port of that host (the SSRF payloads all relied on that).
func (s *proxyServer) workerHostAllowed(scheme, hostport string) bool {
	if s.allowedWorkerHosts == nil {
		return false
	}
	s.mu.RLock()
	t := s.target
	s.mu.RUnlock()
	baseURL := ""
	if t != nil {
		baseURL = t.String()
	}
	return proxyrules.IsTrustedWorker(
		scheme+"://"+hostport,
		baseURL,
		strings.Join(s.allowedWorkerHosts(), ","),
	)
}

// workerHostAllowlist records the worker hosts the trusted backend handed out.
// It is bounded: a compromised backend response must not grow it without limit.
type workerHostAllowlist struct {
	mu    sync.Mutex
	hosts []string
}

const maxAllowedWorkerHosts = 16

func (a *workerHostAllowlist) allow(hostport string) {
	if a == nil || hostport == "" {
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, h := range a.hosts {
		if h == hostport {
			return
		}
	}
	if len(a.hosts) >= maxAllowedWorkerHosts {
		a.hosts = a.hosts[1:]
	}
	a.hosts = append(a.hosts, hostport)
}

func (a *workerHostAllowlist) list() []string {
	if a == nil {
		return nil
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	return append([]string(nil), a.hosts...)
}

func (a *workerHostAllowlist) reset() {
	if a == nil {
		return
	}
	a.mu.Lock()
	a.hosts = nil
	a.mu.Unlock()
}

// maxWorkerProxies bounds the per-target proxy cache: the key derives from a
// client-supplied URL, so an unbounded map is a memory sink.
const maxWorkerProxies = 64

func (s *proxyServer) workerFor(u *url.URL) *httputil.ReverseProxy {
	key := u.Scheme + "://" + u.Host + u.Path
	s.workerMu.Lock()
	defer s.workerMu.Unlock()
	if s.workerProxy == nil {
		s.workerProxy = map[string]*httputil.ReverseProxy{}
	}
	if p, ok := s.workerProxy[key]; ok {
		return p
	}
	if len(s.workerProxy) >= maxWorkerProxies {
		if len(s.workerOrder) > 0 {
			delete(s.workerProxy, s.workerOrder[0])
			s.workerOrder = s.workerOrder[1:]
		}
	}
	p := &httputil.ReverseProxy{
		Director: func(req *http.Request) {
			req.URL.Scheme = u.Scheme
			req.URL.Host = u.Host
			req.URL.Path = u.Path
			req.URL.RawPath = ""
			req.Host = u.Host
		},
		ModifyResponse: stripWorkerCookies,
		Transport:      s.transport,
		ErrorHandler:   s.proxyErrorHandler,
	}
	s.workerProxy[key] = p
	s.workerOrder = append(s.workerOrder, key)
	return p
}

// stripWorkerCookies keeps a worker node from planting cookies on the loopback
// origin: the page talks to us same-origin, so any Set-Cookie here would land
// on 127.0.0.1:<port> and be replayed to the backend.
func stripWorkerCookies(resp *http.Response) error {
	resp.Header.Del("Set-Cookie")
	return nil
}

// proxyErrorHandler answers an unreachable backend with the API's unified error
// envelope instead of ReverseProxy's bare 502 text, so the page's API client
// can tell "server is down" apart from a server-side error and show its own
// message (code 6002 = sfu/proxy transport error). The classified cause is kept
// for /healthz and the crash report.
func (s *proxyServer) proxyErrorHandler(w http.ResponseWriter, r *http.Request, err error) {
	s.recordUpstreamError(err)
	log.Printf("[GOSpeak] loopback proxy: %s %s -> %v (%s)", r.Method, r.URL.Path, err, s.UpstreamError())
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusBadGateway)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"code": 6002,
		"msg":  "backend unreachable",
		"data": nil,
	})
}

// handleHealthz reports liveness only. It never reaches the backend: no target
// configured is still a healthy process.
func (s *proxyServer) handleHealthz(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	s.mu.RLock()
	target := ""
	if s.target != nil {
		target = s.target.String()
	}
	s.mu.RUnlock()
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":                  true,
		"port":                s.port,
		"target":              target,
		"last_upstream_error": s.UpstreamError(),
		"route":               s.RouteName(),
		"route_fallbacks":     s.RouteFallbacks(),
	})
}

// RouteName reports which upstream hop is in use: "direct" or "proxy".
func (s *proxyServer) RouteName() string {
	if router, ok := s.transport.(*upstreamRouter); ok {
		return router.RouteName()
	}
	return "direct"
}

// RouteFallbacks reports how many times the session left the direct route.
func (s *proxyServer) RouteFallbacks() int {
	if router, ok := s.transport.(*upstreamRouter); ok {
		return router.FallbackCount()
	}
	return 0
}

// UpstreamError returns the class of the last backend failure: "" | dns | tls |
// timeout | refused | other.
func (s *proxyServer) UpstreamError() string {
	s.errMu.Lock()
	defer s.errMu.Unlock()
	return s.lastUpstreamError
}

func (s *proxyServer) recordUpstreamError(err error) {
	kind := classifyProxyError(err)
	if kind == "" {
		return
	}
	s.errMu.Lock()
	s.lastUpstreamError = kind
	s.errMu.Unlock()
}

func classifyProxyError(err error) string {
	if err == nil {
		return ""
	}
	var dnsErr *net.DNSError
	if errors.As(err, &dnsErr) {
		return "dns"
	}
	var verifyErr *tls.CertificateVerificationError
	if errors.As(err, &verifyErr) {
		return "tls"
	}
	if errors.Is(err, context.DeadlineExceeded) || os.IsTimeout(err) {
		return "timeout"
	}
	if strings.Contains(err.Error(), "connection refused") {
		return "refused"
	}
	return "other"
}

// modifyMainResponse rewrites backend cookies for the loopback origin and, on
// the ws-endpoint response, records the worker host the backend advertised so
// /wsworker can reach it. The worker host comes from the trusted backend, never
// from the page, which is what keeps the allowlist trustworthy.
func (s *proxyServer) modifyMainResponse(resp *http.Response) error {
	if err := fixCookies(resp); err != nil {
		return err
	}
	if resp.Request != nil && strings.HasSuffix(resp.Request.URL.Path, "/signal/ws-endpoint") {
		s.recordWorkerEndpoint(resp)
	}
	return nil
}

// maxWorkerEndpointBody bounds how much of the ws-endpoint response is
// buffered to read the worker URL. The payload is a few hundred bytes.
const maxWorkerEndpointBody = 64 << 10

// recordWorkerEndpoint reads the ws-endpoint JSON body and allowlists the host
// of the returned worker URL. The body is buffered and restored so the page
// still receives it unchanged.
func (s *proxyServer) recordWorkerEndpoint(resp *http.Response) {
	if resp.Body == nil || resp.Header.Get("Content-Encoding") != "" {
		return
	}
	head, err := io.ReadAll(io.LimitReader(resp.Body, maxWorkerEndpointBody))
	if err != nil {
		resp.Body = io.NopCloser(bytes.NewReader(head))
		resp.ContentLength = int64(len(head))
		return
	}
	resp.Body = struct {
		io.Reader
		io.Closer
	}{io.MultiReader(bytes.NewReader(head), resp.Body), resp.Body}
	if len(head) >= maxWorkerEndpointBody {
		return
	}
	resp.ContentLength = int64(len(head))

	var payload struct {
		Data struct {
			URL string `json:"url"`
		} `json:"data"`
	}
	if json.Unmarshal(head, &payload) != nil {
		return
	}
	u, err := url.Parse(payload.Data.URL)
	if err != nil || u.Host == "" {
		return
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme == "ws" {
		scheme = "http"
	} else if scheme == "wss" {
		scheme = "https"
	}
	if hp, err := proxyrules.NormalizedHostPort(scheme, u.Host); err == nil {
		s.workerHosts.allow(hp)
	}
}

// fixCookies rewrites backend Set-Cookie headers so they stick to the loopback
// origin: a Secure cookie cannot be stored over plain http, and a Domain
// attribute would break host-only scoping. SameSite is normalized to Lax (the
// page talks to us same-origin, so Lax is all that is needed). The rewriting
// is string-level in the shared proxyrules module: it keeps the backend's
// attribute order and any extension attributes, which browsers accept the same.
func fixCookies(resp *http.Response) error {
	values := resp.Header.Values("Set-Cookie")
	if len(values) == 0 {
		return nil
	}
	resp.Header.Del("Set-Cookie")
	for _, v := range values {
		resp.Header.Add("Set-Cookie", proxyrules.RewriteSetCookie(v))
	}
	return nil
}
