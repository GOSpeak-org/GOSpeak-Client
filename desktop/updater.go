package main

import (
	"context"
	"os/exec"
	"runtime"

	"github.com/egoist/mygo"
)

// updaterProgressEvent pushes installer download progress (fraction 0..1) to
// the pages; packages/desktop createUpdater() listens on "updater.progress".
var updaterProgressEvent = mygo.NewEvent[float64](eventUpdaterProgress)

// releasePageURL is where users download releases. 一组件一 Release 后 /releases/latest
// 指向 server Release，里面没有桌面安装包；这里改用按 tag 过滤的 Releases 列表页。
const releasePageURL = "https://github.com/GOSpeak-org/GOSpeak-Client/releases?q=gospeak-desktop-v"

// Updater 只做「检查 GitHub Release + 下载匹配安装包」，不接管安装。
// 自更新 feed（mygo.config.ts 的 updates + 签名）尚未配置，因此不提供
// Check/Install；安装由用户运行下载好的安装包完成。
type Updater struct{}

// OpenReleasePage opens the GitHub releases page in the system browser —
// the fallback when no matching installer is available or a step fails.
func (Updater) OpenReleasePage(ctx context.Context) error {
	return openInBrowser(releasePageURL)
}

// openInBrowser opens url with the platform's default browser.
func openInBrowser(url string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	return cmd.Start()
}
