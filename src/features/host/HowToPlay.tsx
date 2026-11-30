// "How to play" for the room: beside the QR code in the lobby, and in the header's "?".
import { HOW_TO_PLAY } from "../phone/howToPlay";

export function HowToPlay({ size }: { size: "panel" | "modal" }) {
	const panel = size === "panel";
	return (
		<section className={panel ? "w-full max-w-md rounded-3xl bg-ink-900/80 p-6 text-left ring-1 ring-white/5" : "text-left"}>
			{panel && <h2 className="text-3xl">How to play</h2>}
			<ol className={`flex flex-col gap-4 ${panel ? "mt-4" : ""}`}>
				{HOW_TO_PLAY.map((step, i) => (
					<li key={step} className="flex gap-4 text-xl md:text-2xl">
						<span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand font-display text-lg">
							{i + 1}
						</span>
						{step}
					</li>
				))}
			</ol>
		</section>
	);
}
