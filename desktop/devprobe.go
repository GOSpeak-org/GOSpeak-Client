package main

import (
	"context"
	"fmt"
	"net/http"
	"time"
)

// probeDevServer 在 dev 模式下确认 Vite dev server 真的在 devWindowURL 上。
//
// 没有这一步时，忘了先起 dev server（或起了 web target 而非 desktop target）
// 的表现是「窗口白屏」——用户看到的是一个空壳，既没有报错也没有线索。
// 这里在打开窗口前做一次短超时探测，把「地址不对 / 服务没起」变成一条明确的
// 启动日志，而不是留给人猜。
//
// 只做提示，不阻断启动：dev server 可能在宿主启动后几秒才就绪（HMR 首编译慢），
// 窗口加载失败时 windows.go 的崩溃窗会继续兜底。
func probeDevServer(ctx context.Context, url string) error {
	reqCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, url+"/", nil)
	if err != nil {
		return err
	}
	resp, err := (&http.Client{Timeout: 2 * time.Second}).Do(req)
	if err != nil {
		return fmt.Errorf("无法连接 %s: %w", url, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return fmt.Errorf("%s 返回 %s", url, resp.Status)
	}
	return nil
}
