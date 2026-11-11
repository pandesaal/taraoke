// The party PIN as one box per digit. It's a single real input laid over the
// boxes, so typing, backspace, pasting and the phone's code autofill all just work.
import { useState } from "react";

export const PIN_LENGTH = 6;

interface PinInputProps {
	value: string;
	onChange: (pin: string) => void;
	autoFocus?: boolean;
}

export function PinInput({ value, onChange, autoFocus }: PinInputProps) {
	const [focused, setFocused] = useState(false);
	const digits = value.padEnd(PIN_LENGTH).slice(0, PIN_LENGTH).split("");
	// The box the next digit goes into (the last one once all are filled).
	const active = Math.min(value.length, PIN_LENGTH - 1);

	return (
		<div className="relative flex justify-between gap-2">
			{digits.map((digit, i) => (
				<span
					key={i}
					aria-hidden
					className={`flex aspect-[4/5] w-full max-w-14 items-center justify-center rounded-xl bg-ink-600 font-mono text-3xl font-bold transition ${
						focused && i === active ? "ring-2 ring-magenta" : digit.trim() ? "ring-1 ring-white/30" : ""
					}`}>
					{digit.trim()}
				</span>
			))}
			<input
				value={value}
				onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
				onFocus={() => setFocused(true)}
				onBlur={() => setFocused(false)}
				// Digits always go on the end, like the boxes show, wherever the input is tapped.
				onSelect={(event) => {
					const end = event.currentTarget.value.length;
					if (event.currentTarget.selectionStart !== end) event.currentTarget.setSelectionRange(end, end);
				}}
				inputMode="numeric"
				autoComplete="one-time-code"
				aria-label="Party PIN"
				maxLength={PIN_LENGTH}
				required
				pattern={`\\d{${PIN_LENGTH}}`}
				autoFocus={autoFocus}
				// Invisible but on top of the boxes, so tapping any box focuses it.
				className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent opacity-0 outline-none"
			/>
		</div>
	);
}
