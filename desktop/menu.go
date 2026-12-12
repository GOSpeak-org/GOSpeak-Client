package main

import (
	"runtime"

	"github.com/egoist/mygo"
)

// 精简应用菜单栏。
//
// MyGo 默认在 macOS 装上 App / File / Edit / View / Window 五个菜单，
// Windows / Linux 同样有一套默认菜单。GOSpeak 的功能都在自己的界面和托盘里，
// 这些菜单项绝大多数用不到。
//
// macOS 的菜单栏属于应用，且 Cmd+Q 与复制粘贴依赖 App / Edit 菜单，
// 因此只保留这两项；Windows / Linux 直接移除整个菜单栏。
func configureAppMenu() {
	if runtime.GOOS == "darwin" {
		mygo.App.SetMenu(mygo.NewMenu([]*mygo.MenuItem{
			{Role: mygo.RoleAppMenu},
			{Role: mygo.RoleEditMenu},
		}))
		return
	}
	mygo.App.SetMenu(nil)
}
