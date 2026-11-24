// A label that shows almost at once on hover or keyboard focus (the browser's title tooltip takes a second or more).
import type { ReactElement } from "react";

export function Tooltip({
	label,
	side = "bottom",
	align = "center",
	children,
}: {
	label: string;
	side?: "top" | "bottom";
	/** "end" lines the label up with the icon's right edge, for icons at the edge of the screen. */
	align?: "center" | "end";
	children: ReactElement;
}) {
	const place = side === "top" ? "bottom-full mb-2" : "top-full mt-2";
	const line = align === "end" ? "right-0" : "left-1/2 -translate-x-1/2";
	return (
		<span className="group relative inline-flex">
			{children}
			<span
				role="tooltip"
				className={`pointer-events-none absolute z-40 ${place} ${line} rounded-md bg-ink px-2 py-1 text-sm font-semibold whitespace-nowrap text-white opacity-0 shadow-lg shadow-black/30 transition-opacity group-hover:opacity-100 group-hover:delay-150 group-has-[:focus-visible]:opacity-100 group-has-[:focus-visible]:delay-150`}>
				{label}
			</span>
		</span>
	);
}
