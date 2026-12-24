import { useEffect, useState } from "react";
import { inMobile } from "@gospeak/mobile-capabilities";

/** 与 Layout 的移动端判定保持一致：原生移动端外壳或视口 ≤767px。 */
const MOBILE_VIEWPORT_QUERY = "(max-width: 767px)";

function detect(): boolean {
	return (
		typeof window !== "undefined" &&
		(inMobile() || window.matchMedia(MOBILE_VIEWPORT_QUERY).matches)
	);
}

export function useMobileViewport(): boolean {
	const [isMobile, setIsMobile] = useState(detect);

	useEffect(() => {
		if (typeof window === "undefined") return;
		const mq = window.matchMedia(MOBILE_VIEWPORT_QUERY);
		const sync = () => setIsMobile(inMobile() || mq.matches);
		sync();
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	}, []);

	return isMobile;
}
