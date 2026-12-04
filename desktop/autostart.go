package main

import (
	"context"
	"os"
	"os/exec"
	"runtime"
	"strings"
)

// AutoStart reports whether GOSpeak launches on OS login.
// Changing the login item is done in the OS settings, not in the app.
type AutoStart struct{}

func autostartAppName() string {
	exe, err := os.Executable()
	if err != nil {
		return "GOSpeak"
	}
	return strings.TrimSuffix(baseName(exe), ".exe")
}

func baseName(p string) string {
	if i := strings.LastIndexByte(p, '/'); i >= 0 {
		return p[i+1:]
	}
	return p
}

func runOscript(script string) (string, error) {
	out, err := exec.Command("osascript", "-e", script).CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

func (AutoStart) IsEnabled(ctx context.Context) bool {
	if runtime.GOOS != "darwin" {
		return false
	}
	out, err := runOscript(
		`tell application "System Events" to get the name of every login item`,
	)
	if err != nil {
		return false
	}
	for _, name := range strings.Split(out, ",") {
		if strings.TrimSpace(name) == autostartAppName() {
			return true
		}
	}
	return false
}
