package proxyrules

import "testing"

func TestIsProxyPath(t *testing.T) {
	cases := []struct {
		path string
		want bool
	}{
		{"/api/v1/", true},
		{"/api/v1/health", true},
		{"/api/v1", false},
		{"/api/v1foo", false},
		{"/uploads/", true},
		{"/uploads/a.png", true},
		{"/uploads", false},
		{"/uploadsfoo", false},
		{"/livekit/", true},
		{"/livekit/rtc", true},
		{"/livekit", false},
		{"/livekitfoo", false},
		{"/ws", true},
		{"/ws/", false},
		{"/ws/room", false},
		{"/wsfoo", false},
		{"/wsworker", true},
		{"/wsworker/", false},
		{"/wsworker/room", false},
		{"/wsworkerfoo", false},
		{"", false},
		{"/", false},
		{"/healthz", false},
		{"/index.html", false},
	}
	for _, tc := range cases {
		if got := IsProxyPath(tc.path); got != tc.want {
			t.Errorf("IsProxyPath(%q) = %v, want %v", tc.path, got, tc.want)
		}
	}
}

func TestIsProxyPathOrChild(t *testing.T) {
	cases := []struct {
		path string
		want bool
	}{
		{"/api/v1/", true},
		{"/api/v1/health", true},
		{"/api/v1", false},
		{"/api/v1foo", false},
		{"/uploads/", true},
		{"/uploads/a.png", true},
		{"/uploads", false},
		{"/livekit/", true},
		{"/livekit/rtc", true},
		{"/livekit", false},
		{"/ws", true},
		{"/ws/", true},
		{"/ws/room", true},
		{"/wsfoo", false},
		{"/wsworker", true},
		{"/wsworker/", true},
		{"/wsworker/room", true},
		{"/wsworkerfoo", false},
		{"", false},
		{"/", false},
		{"/healthz", false},
		{"/index.html", false},
	}
	for _, tc := range cases {
		if got := IsProxyPathOrChild(tc.path); got != tc.want {
			t.Errorf("IsProxyPathOrChild(%q) = %v, want %v", tc.path, got, tc.want)
		}
	}
}

func TestIsWorkerPath(t *testing.T) {
	cases := []struct {
		path string
		want bool
	}{
		{"/wsworker", true},
		{"/wsworker/", false},
		{"/wsworker/room", false},
		{"/wsworkerfoo", false},
		{"/ws", false},
		{"/api/v1/", false},
		{"", false},
	}
	for _, tc := range cases {
		if got := IsWorkerPath(tc.path); got != tc.want {
			t.Errorf("IsWorkerPath(%q) = %v, want %v", tc.path, got, tc.want)
		}
	}
}

func TestIsWorkerPathOrChild(t *testing.T) {
	cases := []struct {
		path string
		want bool
	}{
		{"/wsworker", true},
		{"/wsworker/", true},
		{"/wsworker/room", true},
		{"/wsworkerfoo", false},
		{"/ws", false},
		{"/ws/", false},
		{"/api/v1/", false},
		{"", false},
	}
	for _, tc := range cases {
		if got := IsWorkerPathOrChild(tc.path); got != tc.want {
			t.Errorf("IsWorkerPathOrChild(%q) = %v, want %v", tc.path, got, tc.want)
		}
	}
}
