import { useEffect, useMemo, useRef } from "react";
import type { Note } from "./referenceNotes";
import { createOctaveFollower, type OctaveFollower } from "./octave";
import type { PitchTrail } from "./pitchTrail";
import { firstNoteEndingAfter, HIT_SEMITONES, pitchDistance, type Scorer } from "./score";

// Visible time around the playhead, which sits a quarter of the way across.
const PAST_MS = 1500;
const FUTURE_MS = 4500;
// Semitones of empty space above and below the song's range.
const RANGE_PADDING = 3;
// Line segments with a longer gap than this between readings are broken.
const MAX_LINE_GAP_MS = 150;
// The ball stays up this long after the last reading before hiding (by default).
const BALL_HOLD_MS = 300;
// Fraction of the remaining distance the ball moves each animation frame.
const BALL_EASING = 0.35;

// Brand colours (see index.css), as canvas can't read CSS variables cheaply.
const UPCOMING_NOTE = "rgb(255 255 255 / 0.85)";
const MISSED_NOTE = "rgb(255 255 255 / 0.22)";
// Someone else's part, in a party.
const OTHERS_NOTE = "rgb(255 255 255 / 0.3)";
const HIT_NOTE = (strength: number) => `rgb(254 39 214 / ${strength})`; // magenta
const PITCH_LINE = "rgb(236 245 8 / 0.9)"; // sunny
const IN_TUNE = "rgb(236 245 8)"; // sunny
const OFF_TUNE = "rgb(246 122 43)"; // orange

/** One party singer's pitch line, in their colour. */
export interface LaneSinger {
	id: string;
	trail: PitchTrail;
	color: string;
	/** The octave shift the singer's phone drew with; without it, the lane picks its own. */
	octaveShift?: () => number;
}

interface NoteLaneProps {
	notes: Note[];
	scorer: Scorer;
	/** Song time being heard right now (the clock minus speaker latency). */
	getTimeMs: () => number;
	/** This device's singer. */
	trail?: PitchTrail;
	/** Octave shift for `trail`; without it, the lane picks its own. */
	octaveShift?: () => number;
	/** How long the ball stays up after the last reading; longer where readings arrive late (the host). */
	ballHoldMs?: number;
	/** Party singers, read every frame. */
	singers?: () => readonly LaneSinger[];
}

/** Karaoke-machine style note bars scrolling past a playhead, with the singer's pitch on top. */
export function NoteLane({ notes, scorer, getTimeMs, trail, octaveShift, ballHoldMs = BALL_HOLD_MS, singers }: NoteLaneProps) {
	const canvasRef = useRef<HTMLCanvasElement>(null);

	const [low, high] = useMemo(() => {
		if (notes.length === 0) return [48, 72];
		let min = Infinity;
		let max = -Infinity;
		for (const note of notes) {
			min = Math.min(min, note.midi);
			max = Math.max(max, note.midi);
		}
		return [min - RANGE_PADDING, max + RANGE_PADDING];
	}, [notes]);

	useEffect(() => {
		const canvas = canvasRef.current;
		const context = canvas?.getContext("2d");
		if (!canvas || !context) return;
		let frame = 0;
		// Per singer: their own octave follower (when not given a shift) and the ball's position.
		const lineState = new Map<string, { follower: OctaveFollower; ballY: number | null }>();

		const draw = () => {
			const ratio = window.devicePixelRatio || 1;
			const width = canvas.clientWidth;
			const height = canvas.clientHeight;
			if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
				canvas.width = width * ratio;
				canvas.height = height * ratio;
			}
			context.setTransform(ratio, 0, 0, ratio, 0, 0);
			context.clearRect(0, 0, width, height);

			const now = getTimeMs();
			const playheadX = width / 4;
			const pxPerMs = width / (PAST_MS + FUTURE_MS);
			const rowHeight = height / (high - low + 1);
			const x = (timeMs: number) => playheadX + (timeMs - now) * pxPerMs;
			const ballRadius = 7;
			// Kept inside the lane, so a far-off pitch shows at the edge instead of vanishing.
			const y = (midi: number) =>
				Math.min(height - ballRadius, Math.max(ballRadius, height - (midi - low + 0.5) * rowHeight));
			const barHeight = Math.max(6, rowHeight * 0.8);

			// Note bars: grey outline, filled gold as they're sung in tune.
			let current: Note | null = null;
			// The note being sung, or else the closest one in time, for placing the singer's octave.
			let nearest: Note | null = null;
			let nearestGap = Infinity;
			for (let i = firstNoteEndingAfter(notes, now - PAST_MS); i < notes.length; i++) {
				const note = notes[i];
				if (note.startMs > now + FUTURE_MS) break;
				if (note.startMs <= now && note.endMs > now) current = note;
				const gap = Math.max(note.startMs - now, now - note.endMs, 0);
				if (gap < nearestGap) {
					nearest = note;
					nearestGap = gap;
				}
				const left = x(note.startMs);
				const barWidth = Math.max(2, (note.endMs - note.startMs) * pxPerMs);
				const top = y(note.midi) - barHeight / 2;
				// White bars to sing, dimmed once they've passed, filling magenta as they're hit.
				const progress = scorer.noteProgress(i);
				context.fillStyle = !scorer.scored(i)
					? OTHERS_NOTE
					: note.endMs < now && progress === 0
						? MISSED_NOTE
						: UPCOMING_NOTE;
				context.beginPath();
				context.roundRect(left, top, barWidth, barHeight, barHeight / 2);
				context.fill();
				if (progress > 0) {
					context.fillStyle = HIT_NOTE(0.45 + 0.55 * progress);
					context.beginPath();
					context.roundRect(left, top, barWidth, barHeight, barHeight / 2);
					context.fill();
				}
			}

			// Playhead.
			context.fillStyle = "rgb(255 255 255 / 0.35)";
			context.fillRect(playheadX - 1, 0, 2, height);

			const lines: { id: string; trail: PitchTrail; color: string | null; octaveShift?: () => number }[] = singers
				? [...singers()]
				: trail
					? [{ id: "", trail, color: null, octaveShift }]
					: [];
			for (const line of lines) {
				let state = lineState.get(line.id);
				if (!state) lineState.set(line.id, (state = { follower: createOctaveFollower(), ballY: null }));

				const latest = line.trail.latestSung();
				const sung = latest && now - latest.timeMs < ballHoldMs ? latest.midi : null;
				const shift = line.octaveShift ? line.octaveShift() : state.follower.update(sung, nearest?.midi ?? null);

				context.lineWidth = 3;
				context.lineCap = "round";
				context.lineJoin = "round";
				context.strokeStyle = line.color ?? PITCH_LINE;
				context.beginPath();
				let previousTime = -Infinity;
				for (const point of line.trail.points()) {
					if (point.timeMs < now - PAST_MS || point.midi === null) continue;
					const px = x(point.timeMs);
					const py = y(point.midi + shift);
					if (point.timeMs - previousTime > MAX_LINE_GAP_MS) context.moveTo(px, py);
					else context.lineTo(px, py);
					previousTime = point.timeMs;
				}
				context.stroke();

				if (sung !== null) {
					const targetY = y(sung + shift);
					state.ballY = state.ballY === null ? targetY : state.ballY + (targetY - state.ballY) * BALL_EASING;
					const inTune = current !== null && pitchDistance(sung, current.midi) <= HIT_SEMITONES;
					const ball = line.color ?? (inTune ? IN_TUNE : OFF_TUNE);
					context.fillStyle = ball;
					context.shadowColor = inTune ? ball : "transparent";
					context.shadowBlur = 16;
					context.beginPath();
					context.arc(playheadX, state.ballY, ballRadius, 0, Math.PI * 2);
					context.fill();
					context.shadowBlur = 0;
				} else {
					state.ballY = null;
				}
			}

			frame = requestAnimationFrame(draw);
		};
		draw();
		return () => cancelAnimationFrame(frame);
	}, [notes, scorer, getTimeMs, trail, octaveShift, ballHoldMs, singers, low, high]);

	return <canvas ref={canvasRef} aria-hidden className="h-full w-full" />;
}
