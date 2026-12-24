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
// macOS 的菜单栏属于应用，Cmd+Q 依赖 App 菜单，因此只保留它；
// Windows / Linux 直接移除整个菜单栏。
//
// Edit 菜单同样去掉：它唯一的作用是把 Cmd+Z/X/C/V/A 经 AppKit 送进页面
// （WebKit 自身不处理 Cmd 组合），代价是菜单栏多一个与产品无关的菜单。
// 若日后要恢复输入框的复制粘贴快捷键，加回 {Role: mygo.RoleEditMenu} 即可。
func configureAppMenu() {
	if runtime.GOOS == "darwin" {
		mygo.App.SetMenu(mygo.NewMenu([]*mygo.MenuItem{
			{Role: mygo.RoleAppMenu},
		}))
		return
	}
	mygo.App.SetMenu(nil)
}
