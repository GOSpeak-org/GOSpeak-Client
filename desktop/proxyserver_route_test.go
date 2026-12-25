package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// TestHandlerRouteTable pins the desktop route table while the path rules move
// to proxyrules. /ws and /wsworker are exact matches on desktop; prefix routes
// keep ServeMux's trailing-slash redirect for their root path.
func TestHandlerRouteTable(t *testing.T) {
	cases := []struct {
		target   string
		status   int
		location string
	}{
		{"/api/v1/", http.StatusServiceUnavailable, ""},
		{"/api/v1/health", http.StatusServiceUnavailable, ""},
		{"/uploads/a.png", http.StatusServiceUnavailable, ""},
		{"/livekit/rtc", http.StatusServiceUnavailable, ""},
		{"/ws", http.StatusServiceUnavailable, ""},
		{"/wsworker", http.StatusBadRequest, ""},
		{"/api/v1?x=1", http.StatusTemporaryRedirect, "/api/v1/?x=1"},
		{"/uploads", http.StatusTemporaryRedirect, "/uploads/"},
		{"/livekit", http.StatusTemporaryRedirect, "/livekit/"},
		{"/api/v1foo", http.StatusOK, ""},
		{"/ws/", http.StatusOK, ""},
		{"/wsfoo", http.StatusOK, ""},
		{"/wsworker/", http.StatusOK, ""},
		{"/wsworker/x", http.StatusOK, ""},
		{"/wsworkerfoo", http.StatusOK, ""},
	}
	s := newServeTestServer()
	h := s.handler()
	for _, tc := range cases {
		t.Run(tc.target, func(t *testing.T) {
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, tc.target, nil))
			if rec.Code != tc.status {
				t.Fatalf("GET %s status = %d, want %d (body %q)", tc.target, rec.Code, tc.status, rec.Body.String())
			}
			if got := rec.Header().Get("Location"); got != tc.location {
				t.Fatalf("GET %s Location = %q, want %q", tc.target, got, tc.location)
			}
		})
	}
}
