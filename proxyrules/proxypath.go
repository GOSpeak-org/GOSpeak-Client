package proxyrules

import "strings"

// Proxy path roots. Desktop and mobile historically differ on websocket routes:
// desktop's ServeMux matches /ws and /wsworker exactly, while mobile accepts
// them as exact-or-child roots (/ws/, /ws/room). Both behaviors are preserved
// here so the path literals live in one place.
const (
	proxyAPIPrefix     = "/api/v1/"
	proxyUploadsPrefix = "/uploads/"
	proxyLiveKitPrefix = "/livekit/"
	proxyWebSocketPath = "/ws"
	proxyWorkerPath    = "/wsworker"
)

// IsProxyPath reports whether path is reverse-proxied by desktop. Prefix routes
// match subtrees; /ws and /wsworker require an exact match.
func IsProxyPath(path string) bool {
	return hasProxyPrefix(path) || path == proxyWebSocketPath || path == proxyWorkerPath
}

// IsProxyPathOrChild reports whether path is reverse-proxied by mobile. Prefix
// routes match subtrees; /ws and /wsworker also accept their / child paths.
func IsProxyPathOrChild(path string) bool {
	return hasProxyPrefix(path) || isPathOrChild(path, proxyWebSocketPath) || isPathOrChild(path, proxyWorkerPath)
}

// IsWorkerPath reports whether path is desktop's worker tunnel route.
func IsWorkerPath(path string) bool {
	return path == proxyWorkerPath
}

// IsWorkerPathOrChild reports whether path is mobile's worker tunnel route.
func IsWorkerPathOrChild(path string) bool {
	return isPathOrChild(path, proxyWorkerPath)
}

func hasProxyPrefix(path string) bool {
	return strings.HasPrefix(path, proxyAPIPrefix) ||
		strings.HasPrefix(path, proxyUploadsPrefix) ||
		strings.HasPrefix(path, proxyLiveKitPrefix)
}

func isPathOrChild(path, root string) bool {
	return path == root || strings.HasPrefix(path, root+"/")
}
