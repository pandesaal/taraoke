// YIN pitch detection (de Cheveigné & Kawahara, 2002), shared by the live mic
// detector and the reference note extraction. Unlike pitchfinder's YIN, it only
// searches periods in the singing range (breath noise makes false dips at very
// short periods) and falls back to the clearest period when no dip passes the
// strict threshold, so breathy singing, a noisy mic or music bleeding into the
// mic still give a reading.

export interface YinOptions {
	sampleRate: number;
	minFreq: number;
	maxFreq: number;
	/** The first period whose dip is below this is taken (lower is stricter). */
	threshold?: number;
	/** With no dip below `threshold`, the deepest dip is taken if it's below this. */
	fallback?: number;
}

/** Returns a detector for windows of `windowLength` samples: frequency in Hz, or null when unpitched. */
export function createYin(windowLength: number, options: YinOptions) {
	const { sampleRate, minFreq, maxFreq, threshold = 0.15, fallback = 0.35 } = options;
	const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
	const maxTau = Math.min(Math.ceil(sampleRate / minFreq), windowLength >> 1);
	const length = windowLength - maxTau;
	const difference = new Float32Array(maxTau + 1);

	return (window: Float32Array): number | null => {
		for (let tau = 1; tau <= maxTau; tau++) {
			let sum = 0;
			for (let i = 0; i < length; i++) {
				const delta = window[i] - window[i + tau];
				sum += delta * delta;
			}
			difference[tau] = sum;
		}
		// Cumulative mean normalized difference.
		let running = 0;
		for (let tau = 1; tau <= maxTau; tau++) {
			running += difference[tau];
			difference[tau] = running > 0 ? (difference[tau] * tau) / running : 1;
		}

		let best = -1;
		for (let tau = minTau; tau <= maxTau; tau++) {
			if (difference[tau] < threshold) {
				while (tau + 1 <= maxTau && difference[tau + 1] < difference[tau]) tau++;
				best = tau;
				break;
			}
		}
		if (best < 0) {
			for (let tau = minTau; tau <= maxTau; tau++) {
				if (best < 0 || difference[tau] < difference[best]) best = tau;
			}
			if (difference[best] >= fallback) return null;
		}

		// Parabolic interpolation between neighbouring periods for sub-sample accuracy.
		let period = best;
		if (best > minTau && best < maxTau) {
			const [a, b, c] = [difference[best - 1], difference[best], difference[best + 1]];
			const denominator = a - 2 * b + c;
			if (denominator !== 0) period += (a - c) / (2 * denominator);
		}
		return sampleRate / period;
	};
}
