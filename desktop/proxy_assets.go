package main

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"
	"sync"
	"time"
)

// serveDist serves the embedded frontend with an SPA history fallback: any
// path without a file extension falls back to index.html so routes like
// /domain/test or /login work on deep links. A missing URL *with* an extension is a
// real 404 — answering it with index.html would hand an HTML page to a <script>
// tag and turn a build mistake into a confusing MIME error.
func (s *proxyServer) serveDist(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/" {
		startupMark("first page request from the WebView")
	}
	name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
	if name == "" || name == "." || !fs.ValidPath(name) {
		s.serveIndex(w, r)
		return
	}
	// Compression sidecars written by the build are not public URLs.
	if strings.HasSuffix(name, ".gz") {
		http.NotFound(w, r)
		return
	}
	if s.serveAsset(w, r, name) == nil {
		return
	}
	// An SPA route has no extension and falls back to index.html; a missing
	// asset stays a 404.
	if path.Ext(name) == "" {
		s.serveIndex(w, r)
		return
	}
	http.NotFound(w, r)
}

func (s *proxyServer) serveIndex(w http.ResponseWriter, r *http.Request) {
	if err := s.serveAsset(w, r, "index.html"); err != nil {
		http.Error(w, "frontend not built", http.StatusInternalServerError)
	}
}

// serveAsset writes one embedded file from the in-memory cache. It returns the
// error from loading the asset so callers can fall back (SPA routes) or 404.
//
// Headers set here:
//   - Cache-Control: hashed build output (assets/, chunks/, entries/) is
//     content-addressed, so it can be cached forever; index.html must always be
//     revalidated or an app update would keep loading stale chunk URLs;
//   - ETag + ServeContent: a reload revalidates with a 304 instead of
//     re-downloading ~2 MB of JS;
//   - Content-Encoding: gzip for text assets when the page accepts it (skipped
//     for Range requests, which address the identity encoding).
func (s *proxyServer) serveAsset(w http.ResponseWriter, r *http.Request, name string) error {
	a, err := s.assets.get(s.dist, name)
	if err != nil {
		return err
	}

	h := w.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Cache-Control", cacheControlFor(name))
	// The representation depends on Accept-Encoding in both branches, so Vary
	// must be set unconditionally or a shared cache can serve gzip bytes to a
	// client that did not ask for them.
	h.Set("Vary", "Accept-Encoding")
	// ServeContent sniffs the Content-Type from the (possibly gzipped) body,
	// which labels every compressed asset application/x-gzip. The path is the
	// only trustworthy source, and the .map extension is not in Go's table.
	h.Set("Content-Type", contentTypeFor(name))

	etag := a.etag
	body := a.body
	enc := "identity"
	if a.gz != nil && r.Header.Get("Range") == "" && acceptsGzip(r.Header.Get("Accept-Encoding")) {
		h.Set("Content-Encoding", "gzip")
		etag = strings.TrimSuffix(a.etag, `"`) + `-gz"`
		body = a.gz
		enc = "gzip"
	}
	h.Set("ETag", etag)
	startupMark("serve %s (%d B %s)", name, len(body), enc)

	// ServeContent keeps Range, If-Range, If-None-Match and If-Modified-Since
	// handling (plus HEAD) off our hands.
	http.ServeContent(w, r, name, a.modTime, bytes.NewReader(body))
	return nil
}

// cacheControlFor picks the caching policy for a dist path.
func cacheControlFor(name string) string {
	switch {
	case name == "index.html":
		// Revalidate on every load: it references the hashed chunk names.
		return "no-cache"
	case strings.HasPrefix(name, "assets/"),
		strings.HasPrefix(name, "chunks/"),
		strings.HasPrefix(name, "entries/"):
		return "public, max-age=31536000, immutable"
	default:
		// Unhashed files (favicons, presets/): short cache, revalidate soon.
		return "public, max-age=3600"
	}
}

// contentTypeFor maps a dist path to its media type. Source maps are missing
// from Go's table, and everything else goes through mime.TypeByExtension so
// the browser still gets the charset-bearing type it expects.
func contentTypeFor(name string) string {
	ext := strings.ToLower(path.Ext(name))
	if ext == ".map" {
		return "application/json"
	}
	if ct := mime.TypeByExtension(ext); ct != "" {
		return ct
	}
	return "application/octet-stream"
}

// acceptsGzip reports whether an Accept-Encoding header value allows gzip.
func acceptsGzip(v string) bool {
	for _, part := range strings.Split(v, ",") {
		part = strings.TrimSpace(part)
		if i := strings.IndexByte(part, ';'); i >= 0 {
			part = strings.TrimSpace(part[:i])
		}
		if strings.EqualFold(part, "gzip") {
			return true
		}
	}
	return false
}

// compressibleExtensions are the embedded asset types worth gzipping: text and
// wasm. Images, fonts and icons are already compressed containers.
var compressibleExtensions = map[string]bool{
	".js":   true,
	".mjs":  true,
	".css":  true,
	".html": true,
	".json": true,
	".svg":  true,
	".txt":  true,
	".xml":  true,
	".map":  true,
	".wasm": true,
}

// staticAsset is one file from the embedded dist, held in memory together with
// its gzip encoding and ETag so a page load is a memcpy, not a disk read.
type staticAsset struct {
	body    []byte
	gz      []byte // nil when not compressible / not smaller
	etag    string
	modTime time.Time
}

// assetCache is the read-through cache in front of the embedded dist.
//
// The whole frontend is ~2 MB, so keeping it (plus gzip) resident costs a few
// MB and removes every asset read from the reload path. Loads are serialized:
// they are rare (once per file per process) and this keeps the background
// warm-up from duplicating work the first page load is already doing.
type assetCache struct {
	mu    sync.Mutex
	items map[string]*staticAsset
}

func newAssetCache() *assetCache {
	return &assetCache{items: map[string]*staticAsset{}}
}

// get returns the cached asset, loading and compressing it on first use.
func (c *assetCache) get(dist fs.FS, name string) (*staticAsset, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if a, ok := c.items[name]; ok {
		return a, nil
	}

	f, err := dist.Open(name)
	if err != nil {
		return nil, err
	}
	defer func() { _ = f.Close() }()
	stat, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if stat.IsDir() {
		return nil, fs.ErrNotExist
	}
	body, err := io.ReadAll(f)
	if err != nil {
		return nil, err
	}

	sum := sha256.Sum256(body)
	a := &staticAsset{
		body:    body,
		etag:    `"` + hex.EncodeToString(sum[:8]) + `"`,
		modTime: stat.ModTime(),
	}
	if compressibleExtensions[strings.ToLower(path.Ext(name))] && len(body) >= 512 {
		// Prefer the .gz sidecar the desktop build writes next to each asset
		// (see mygo.config.ts): then a launch compresses nothing at all. The
		// runtime fallback keeps `go run`, `mygo dev` and tests working from a
		// plain dist.
		if gz, err := fs.ReadFile(dist, name+".gz"); err == nil && len(gz) > 0 && len(gz) < len(body) {
			a.gz = gz
		} else if gz, err := gzipBytes(body); err == nil && len(gz) < len(body) {
			a.gz = gz
		}
	}
	c.items[name] = a
	return a, nil
}

// warm pre-loads and pre-compresses every compressible asset, so the first page
// load after launch hits a fully warm cache. Runs in the background; failures
// are irrelevant (the asset is simply loaded on demand later).
func (c *assetCache) warm(dist fs.FS) {
	_ = fs.WalkDir(dist, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || strings.HasSuffix(p, ".gz") {
			// .gz sidecars are read as part of their asset, not on their own.
			return nil
		}
		if compressibleExtensions[strings.ToLower(path.Ext(p))] {
			_, _ = c.get(dist, p)
		}
		return nil
	})
}

// gzipBytes compresses b at the default level: the balance point for one-off
// work on a few hundred KB of JS (level 9 buys a couple of percent for several
// times the CPU).
func gzipBytes(b []byte) ([]byte, error) {
	var buf bytes.Buffer
	buf.Grow(len(b) / 3)
	zw, err := gzip.NewWriterLevel(&buf, gzip.DefaultCompression)
	if err != nil {
		return nil, err
	}
	if _, err := zw.Write(b); err != nil {
		return nil, err
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
