package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestProbeDevServer(t *testing.T) {
	t.Run("dev server 可达时返回 nil", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			_, _ = w.Write([]byte("ok"))
		}))
		defer srv.Close()

		if err := probeDevServer(context.Background(), srv.URL); err != nil {
			t.Fatalf("probeDevServer(%q) = %v, want nil", srv.URL, err)
		}
	})

	t.Run("dev server 返回 4xx/5xx 时报错", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusInternalServerError)
		}))
		defer srv.Close()

		err := probeDevServer(context.Background(), srv.URL)
		if err == nil {
			t.Fatal("probeDevServer() = nil, want error")
		}
		if !strings.Contains(err.Error(), "500") {
			t.Fatalf("error = %v, want it to mention the status", err)
		}
	})

	t.Run("dev server 未启动时报错", func(t *testing.T) {
		// 先起再关，拿到一个确定没人监听的地址。
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
		url := srv.URL
		srv.Close()

		if err := probeDevServer(context.Background(), url); err == nil {
			t.Fatal("probeDevServer() = nil, want a connection error")
		}
	})
}

func TestDevWindowURLUsesIPv4Loopback(t *testing.T) {
	// Vite 只监听 IPv4，而 macOS 上 localhost 会优先解析到 ::1：
	// 用 localhost 会让 WebView 连不上（白屏）。这里把地址钉死。
	if !strings.HasPrefix(devWindowURL, "http://127.0.0.1:") {
		t.Fatalf("devWindowURL = %q, want an IPv4 loopback URL", devWindowURL)
	}
	if strings.Contains(devWindowURL, "localhost") {
		t.Fatalf("devWindowURL = %q, must not use localhost", devWindowURL)
	}
}
