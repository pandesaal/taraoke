import { useEffect, useState } from "react";

const ACTIVITY = ["pointermove", "pointerdown", "keydown"] as const;

/** True once `ms` pass with no mouse, touch or key activity. */
export function useIdle(ms: number): boolean {
	const [idle, setIdle] = useState(false);
	useEffect(() => {
		let timer = window.setTimeout(() => setIdle(true), ms);
		const onActivity = () => {
			setIdle(false);
			window.clearTimeout(timer);
			timer = window.setTimeout(() => setIdle(true), ms);
		};
		for (const event of ACTIVITY) window.addEventListener(event, onActivity);
		return () => {
			window.clearTimeout(timer);
			for (const event of ACTIVITY) window.removeEventListener(event, onActivity);
		};
	}, [ms]);
	return idle;
}
