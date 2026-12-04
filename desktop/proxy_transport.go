package main

import (
	"crypto/tls"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// proxyTransport is the connection pool both reverse proxies share.
//
// The default Transport only keeps 2 idle connections per host, which makes the
// page's burst of parallel API calls (and the overlay's polling) pay for a new
// TCP/TLS handshake every few requests; it also honours HTTP(S)_PROXY, which on
// a developer machine can hijack loopback→backend traffic that the user never
// meant to route through a proxy. Neither is what a desktop client wants.
//
// Two pools are built from it: one that never proxies (the direct route) and
// one that follows the OS/environment proxy (the fallback route). upstreamRouter
// decides which one a request takes.
func proxyTransport() *http.Transport {
	return newProxyTransport(nil)
}

func newProxyTransport(proxy func(*http.Request) (*url.URL, error)) *http.Transport {
	return &http.Transport{
		Proxy: proxy,
		// 每个解析地址单独限时：一个被黑洞的 Cloudflare 边缘 IP 不能吃掉整个
		// 拨号预算，让健康的兄弟地址永远轮不到（见 proxyroute.go 的 dialRace）。
		DialContext: multiDialContext(
			&net.Dialer{Timeout: perAttemptDial, KeepAlive: 30 * time.Second},
			perAttemptDial,
			dialStagger,
		),
		// 只走 HTTP/1.1：WebSocket 握手带 Connection/Upgrade，Go 的 HTTP/2
		// 客户端直接拒绝这类头。proxyRoundTripper 只把升级请求交给这里，
		// 普通 API 仍走 h2。
		ForceAttemptHTTP2:   false,
		TLSNextProto:        map[string]func(string, *tls.Conn) http.RoundTripper{},
		MaxIdleConns:        64,
		MaxIdleConnsPerHost: 16,
		IdleConnTimeout:     90 * time.Second,
		TLSHandshakeTimeout: 5 * time.Second,
		// 后端连上但不回响应时必须尽快失败给页面，而不是让 axios 干等 50s。
		ResponseHeaderTimeout: upstreamHeaderTimeout,
		ExpectContinueTimeout: time.Second,
	}
}

func newHTTP2Transport(proxy func(*http.Request) (*url.URL, error)) *http.Transport {
	tr := newProxyTransport(proxy)
	tr.ForceAttemptHTTP2 = true
	tr.TLSNextProto = nil // let crypto/tls negotiate h2 again
	tr.Protocols = http1AndHTTP2()
	// HTTP/2 has no ResponseHeaderTimeout, so a half-open connection would hang
	// until the page's 50s timeout. Ping an idle connection and drop it when the
	// peer stops answering.
	tr.HTTP2 = &http.HTTP2Config{
		SendPingTimeout: 30 * time.Second,
		PingTimeout:     10 * time.Second,
	}
	return tr
}

// http1AndHTTP2 lets the TLS handshake offer h2 while keeping h1 as the
// fallback for a backend that does not speak it.
func http1AndHTTP2() *http.Protocols {
	p := new(http.Protocols)
	p.SetHTTP1(true)
	p.SetHTTP2(true)
	return p
}

// proxyRoundTripper downgrades a request to HTTP/1.1 only when it needs to be
// one: a WebSocket (or any Connection: Upgrade) handshake cannot travel over
// HTTP/2 with Go's client, while everything else benefits from h2. This is the
// automatic downgrade — no configuration, and a backend that negotiates h2 no
// longer turns /ws and /wsworker into 502.
type proxyRoundTripper struct {
	http11 *http.Transport
	http2  *http.Transport
}

func newProxyRoundTripper() *proxyRoundTripper {
	return newProxyRoundTripperWith(nil)
}

func newProxyRoundTripperWith(proxy func(*http.Request) (*url.URL, error)) *proxyRoundTripper {
	return &proxyRoundTripper{
		http11: newProxyTransport(proxy),
		http2:  newHTTP2Transport(proxy),
	}
}

func (t *proxyRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	if isUpgradeRequest(req) {
		return t.http11.RoundTrip(req)
	}
	return t.http2.RoundTrip(req)
}

// isUpgradeRequest reports whether a request asks for a protocol switch.
// ReverseProxy sets these headers on the outbound request before RoundTrip.
func isUpgradeRequest(req *http.Request) bool {
	return req.Header.Get("Upgrade") != "" ||
		strings.EqualFold(req.Header.Get("Connection"), "upgrade")
}
