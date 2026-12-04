package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sync"

	"github.com/egoist/mygo"
)

// CloseAction is what the main window's close button does. The value is
// persisted in app-config.json so the choice survives a restart; "ask" shows
// the native dialog on every close.
type CloseAction string

const (
	// CloseActionAsk shows the close dialog: hide to tray, or quit.
	CloseActionAsk CloseAction = "ask"
	// CloseActionTray hides the window and keeps the app running in the tray.
	CloseActionTray CloseAction = "tray"
	// CloseActionQuit quits the app, as the close button of an app without a
	// tray would.
	CloseActionQuit CloseAction = "quit"
)

// appConfigFileName holds the desktop-wide preferences that belong to neither
// the server nor the overlay: those keep their own files.
const appConfigFileName = "app-config.json"

// appConfigFile is the on-disk shape. Keep the JSON tags in sync with
// packages/desktop/src/capabilities/appConfig.ts.
type appConfigFile struct {
	CloseAction CloseAction `json:"closeAction"`
}

var (
	appConfigMu sync.Mutex
	closeAction = CloseActionAsk
)

// parseCloseAction validates a close action, "" meaning the default. The
// setting arrives from the close dialog and from the settings page, so it is
// checked at both entry points and only the three known values pass.
func parseCloseAction(raw string) (CloseAction, error) {
	switch action := CloseAction(raw); action {
	case CloseActionAsk, CloseActionTray, CloseActionQuit:
		return action, nil
	case "":
		return CloseActionAsk, nil
	}
	return "", fmt.Errorf("unknown close action %q", raw)
}

// currentCloseAction returns the in-memory setting.
func currentCloseAction() CloseAction {
	appConfigMu.Lock()
	defer appConfigMu.Unlock()
	return closeAction
}

// setCloseAction records the choice and persists it. A failed write leaves the
// choice in effect for this run: it is a preference, not a command.
func setCloseAction(action CloseAction) error {
	appConfigMu.Lock()
	closeAction = action
	appConfigMu.Unlock()
	return writeAppConfig()
}

// writeAppConfig persists the current setting to the user-data directory.
func writeAppConfig() error {
	appConfigMu.Lock()
	cfg := appConfigFile{CloseAction: closeAction}
	appConfigMu.Unlock()

	dir, err := mygo.App.Path(mygo.PathUserData)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	encoded, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, appConfigFileName), encoded, 0o644)
}

// loadAppConfig reads the persisted preferences. Safe to call once during
// startup; a missing file keeps the defaults, a corrupt or unknown one is
// backed up and replaced by them.
func loadAppConfig() {
	dir, err := mygo.App.Path(mygo.PathUserData)
	if err != nil {
		return
	}
	path := filepath.Join(dir, appConfigFileName)
	data, err := os.ReadFile(path)
	if err != nil {
		return // no config yet: ask on close
	}
	var cfg appConfigFile
	if err := json.Unmarshal(data, &cfg); err != nil {
		backup, _ := backupCorruptConfig(path)
		log.Printf("[GOSpeak] app config is corrupt, backed up to %s", backup)
		return
	}
	action, err := parseCloseAction(string(cfg.CloseAction))
	if err != nil {
		backup, _ := backupCorruptConfig(path)
		log.Printf("[GOSpeak] app config is invalid (%v), backed up to %s", err, backup)
		return
	}
	appConfigMu.Lock()
	closeAction = action
	appConfigMu.Unlock()
}

// AppConfig exposes the desktop-wide preferences to the embedded page, which
// shows them in the settings UI.
type AppConfig struct{}

// GetCloseAction returns what closing the main window does.
func (AppConfig) GetCloseAction(context.Context) string {
	return string(currentCloseAction())
}

// SetCloseAction persists what closing the main window should do: "ask" to
// show the dialog, "tray" to hide, "quit" to exit.
func (AppConfig) SetCloseAction(_ context.Context, action string) error {
	parsed, err := parseCloseAction(action)
	if err != nil {
		return err
	}
	return setCloseAction(parsed)
}
