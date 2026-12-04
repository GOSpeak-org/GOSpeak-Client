package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/egoist/mygo"
)

// useUserData points the app's user-data directory at a fresh temp dir for the
// duration of the test, so config files never touch the real profile.
func useUserData(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	mygo.App.SetPath(mygo.PathUserData, dir)
	t.Cleanup(func() {
		mygo.App.SetPath(mygo.PathUserData, "")
		resetAppConfig(t)
	})
	return dir
}

// resetAppConfig restores the in-memory defaults.
func resetAppConfig(t *testing.T) {
	t.Helper()
	appConfigMu.Lock()
	closeAction = CloseActionAsk
	appConfigMu.Unlock()
}

func TestParseCloseAction(t *testing.T) {
	cases := []struct {
		name    string
		in      string
		want    CloseAction
		wantErr bool
	}{
		{"ask", "ask", CloseActionAsk, false},
		{"tray", "tray", CloseActionTray, false},
		{"quit", "quit", CloseActionQuit, false},
		{"empty means ask", "", CloseActionAsk, false},
		{"unknown", "minimize", "", true},
		{"wrong case", "Tray", "", true},
		{"padded", " tray ", "", true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parseCloseAction(tc.in)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("parseCloseAction(%q) = %q, want an error", tc.in, got)
				}
				return
			}
			if err != nil {
				t.Fatalf("parseCloseAction(%q) = %v", tc.in, err)
			}
			if got != tc.want {
				t.Fatalf("parseCloseAction(%q) = %q, want %q", tc.in, got, tc.want)
			}
		})
	}
}

func TestSetCloseActionPersists(t *testing.T) {
	dir := useUserData(t)

	if err := setCloseAction(CloseActionTray); err != nil {
		t.Fatalf("setCloseAction(tray) = %v", err)
	}
	if got := currentCloseAction(); got != CloseActionTray {
		t.Fatalf("close action = %q, want %q", got, CloseActionTray)
	}

	data, err := os.ReadFile(filepath.Join(dir, appConfigFileName))
	if err != nil {
		t.Fatalf("reading %s: %v", appConfigFileName, err)
	}
	var cfg appConfigFile
	if err := json.Unmarshal(data, &cfg); err != nil {
		t.Fatalf("decoding %s: %v", appConfigFileName, err)
	}
	if cfg.CloseAction != CloseActionTray {
		t.Fatalf("persisted close action = %q, want %q", cfg.CloseAction, CloseActionTray)
	}
}

func TestLoadAppConfigRoundTrip(t *testing.T) {
	useUserData(t)

	if err := setCloseAction(CloseActionQuit); err != nil {
		t.Fatalf("setCloseAction(quit) = %v", err)
	}
	// A fresh process starts from the default and reads the file back.
	resetAppConfig(t)
	if got := currentCloseAction(); got != CloseActionAsk {
		t.Fatalf("reset close action = %q, want %q", got, CloseActionAsk)
	}

	loadAppConfig()
	if got := currentCloseAction(); got != CloseActionQuit {
		t.Fatalf("loaded close action = %q, want %q", got, CloseActionQuit)
	}
}

func TestLoadAppConfigWithoutFileKeepsAsking(t *testing.T) {
	useUserData(t)
	resetAppConfig(t)

	loadAppConfig()
	if got := currentCloseAction(); got != CloseActionAsk {
		t.Fatalf("close action = %q, want %q", got, CloseActionAsk)
	}
}

func TestLoadAppConfigBacksUpCorruptFile(t *testing.T) {
	dir := useUserData(t)
	resetAppConfig(t)

	path := filepath.Join(dir, appConfigFileName)
	if err := os.WriteFile(path, []byte("{ not json"), 0o644); err != nil {
		t.Fatalf("writing corrupt config: %v", err)
	}

	loadAppConfig()

	if got := currentCloseAction(); got != CloseActionAsk {
		t.Fatalf("close action = %q, want %q", got, CloseActionAsk)
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("corrupt config was not moved away (stat err = %v)", err)
	}
	backups, err := filepath.Glob(path + ".corrupt-*")
	if err != nil {
		t.Fatalf("globbing backups: %v", err)
	}
	if len(backups) != 1 {
		t.Fatalf("found %d backups, want 1", len(backups))
	}
}

func TestLoadAppConfigBacksUpUnknownValue(t *testing.T) {
	dir := useUserData(t)
	resetAppConfig(t)

	path := filepath.Join(dir, appConfigFileName)
	if err := os.WriteFile(path, []byte(`{"closeAction":"minimize"}`), 0o644); err != nil {
		t.Fatalf("writing config: %v", err)
	}

	loadAppConfig()

	if got := currentCloseAction(); got != CloseActionAsk {
		t.Fatalf("close action = %q, want %q", got, CloseActionAsk)
	}
	backups, err := filepath.Glob(path + ".corrupt-*")
	if err != nil {
		t.Fatalf("globbing backups: %v", err)
	}
	if len(backups) != 1 {
		t.Fatalf("found %d backups, want 1", len(backups))
	}
}

func TestSetCloseActionBindingRejectsUnknown(t *testing.T) {
	useUserData(t)
	resetAppConfig(t)

	if err := (AppConfig{}).SetCloseAction(t.Context(), "minimize"); err == nil {
		t.Fatal("SetCloseAction accepted an unknown action")
	}
	if got := currentCloseAction(); got != CloseActionAsk {
		t.Fatalf("rejected action changed the setting to %q", got)
	}
	if _, err := os.Stat(filepath.Join(useUserDataPath(t), appConfigFileName)); !os.IsNotExist(err) {
		t.Fatal("a rejected action must not write the config file")
	}
}

// configFileExists reports whether name was written to dir.
func configFileExists(dir, name string) bool {
	_, err := os.Stat(filepath.Join(dir, name))
	return err == nil
}

func useUserDataPath(t *testing.T) string {
	t.Helper()
	dir, err := mygo.App.Path(mygo.PathUserData)
	if err != nil {
		t.Fatalf("resolving user data dir: %v", err)
	}
	return dir
}
