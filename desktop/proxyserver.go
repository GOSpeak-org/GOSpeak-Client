package main

// Local loopback reverse proxy — the heart of "desktop ships its own web UI".
//
// The desktop window loads http://127.0.0.1:<port>/ served by THIS process, so
// the page and its API/WS calls share one origin (no CORS, cookies work
// normally). This server:
//   - serves the embedded web frontend (webui/dist, SPA history fallback);
//   - reverse-proxies /api/v1, /uploads, /livekit and /ws to the configured
//     backend base URL (server-to-server, browser same-origin policy does not
//     apply);
//   - rewrites Set-Cookie (strips Secure/Domain) so backend session cookies
//     stick to the loopback origin;
//   - forwards /wsworker?target=<ws-url> to SFU/signaling worker nodes,
//     carrying the session cookie the page sends (same origin). Only hosts the
//     trusted backend handed out (or the configured base URL host) are
//     reachable, the upgrade must come from the loopback origin, and worker
//     responses never set cookies on the loopback origin.
//
// Changing the base URL simply swaps the proxy target — the page never sees a
// cross-origin request.

import (
	"embed"
	"io/fs"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"sync"

	"gospeak/proxyrules"
)

//go:embed all:webui/dist
var embeddedDist embed.FS

type proxyServer struct {
	mu     sync.RWMutex
	target *url.URL

	// port is the loopback port, reported by /healthz and the watchdog.
	port     int
	listener net.Listener
	srv      *http.Server

	errMu             sync.Mutex
	lastUpstreamError string

	dist      fs.FS
	mainProxy *httputil.ReverseProxy
	// transport is shared by the main and worker proxies so idle connections to
	// the backend (and to SFU nodes) are reused across both. It routes upgrade
	// requests over HTTP/1.1 and everything else over HTTP/2.
	transport http.RoundTripper

	// assets caches the embedded dist in memory: a page reload re-reads nothing
	// from disk, and gzip is computed once per file (see assetCache).
	assets *assetCache

	workerMu    sync.Mutex
	workerProxy map[string]*httputil.ReverseProxy
	workerOrder []string

	// workerHosts holds the worker host:port values the backend advertised via
	// ws-endpoint. Together with the configured base URL host they form the
	// allowlist for /wsworker.
	workerHosts *workerHostAllowlist

	// allowedWorkerHosts is injected by the caller and must return only hosts
	// the trusted backend handed out (the ws-endpoint worker host plus the
	// configured base URL host). nil means "nothing is allowed": the /wsworker
	// route is an SSRF primitive without it, so the default is fail-closed.
	allowedWorkerHosts func() []string
}

// handler wires the loopback routes: health first, then the shared proxy path
// rules (see proxyrules), and the static frontend last (it owns "/" and the SPA
// fallback).
func (s *proxyServer) handler() http.Handler {
	mux := http.NewServeMux()
	// Liveness only: answered by this process without touching the backend.
	mux.HandleFunc("/healthz", s.handleHealthz)
	mux.HandleFunc("/", s.route)
	return mux
}

// route classifies a request with the shared desktop proxy path predicates.
// Prefix routes and the exact /ws and /wsworker routes go upstream; everything
// else is served from the embedded frontend.
func (s *proxyServer) route(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Path
	if proxyrules.IsProxyPath(path) {
		if proxyrules.IsWorkerPath(path) {
			s.handleWorker(w, r)
		} else {
			s.handleProxied(w, r)
		}
		return
	}
	// The mux used to own subtree-root redirects (/api/v1 -> /api/v1/). Keep
	// them for the shared prefix routes now that the catch-all dispatches.
	if proxyrules.IsProxyPath(path + "/") {
		target := path + "/"
		if r.URL.RawQuery != "" {
			target += "?" + r.URL.RawQuery
		}
		http.Redirect(w, r, target, http.StatusTemporaryRedirect)
		return
	}
	s.serveDist(w, r)
}
