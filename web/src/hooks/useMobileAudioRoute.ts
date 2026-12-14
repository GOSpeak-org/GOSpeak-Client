import {
	createAudioRoute,
	inMobile,
	type AudioRouteKind,
	type AudioRouteOption,
} from "@gospeak/mobile-capabilities";
import { useEffect, useMemo, useRef, useState } from "react";

/**
 * 移动端音频路由选择器的状态源。
 *
 * 原生路由是权威状态：挂载时从插件拉取候选与当前值，切换后回读一次。
 * Web / 桌面目标下 inMobile() 为 false，不发起任何插件调用。
 */
export function useMobileAudioRoute() {
	const route = useMemo(() => createAudioRoute(), []);
	const [options, setOptions] = useState<AudioRouteOption[]>([]);
	const [current, setCurrent] = useState<AudioRouteKind>("speaker");
	// 组件是否仍挂载：原生调用跨桥可能晚于卸载返回，写 state 前必须检查
	const aliveRef = useRef(true);

	useEffect(() => {
		if (!inMobile()) return;
		let alive = true;
		aliveRef.current = true;
		void route.list().then((list) => {
			if (alive) setOptions(list);
		});
		void route.refresh().then(() => {
			// 原生 refresh 可能比卸载慢（插件调用跨桥）：alive 之后才允许写 state
			if (alive) setCurrent(route.current());
		});
		// 系统级路由变化（插拔耳机 / 蓝牙上下线 / 切听筒）由原生推上来
		const stopListening = route.onRouteChange((kind) => {
			if (alive) setCurrent(kind);
		});
		return () => {
			alive = false;
			aliveRef.current = false;
			stopListening();
		};
	}, [route]);

	const select = async (kind: AudioRouteKind) => {
		await route.set(kind);
		await route.refresh();
		if (!aliveRef.current) return;
		setCurrent(route.current());
	};

	return { options, current, select };
}
