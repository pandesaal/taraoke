// Team meter, party leaderboard and the end-of-party summary.
import { Crown, Trophy } from "lucide-react";
import type { RoomState } from "../../../shared/events";
import { partySummary, type PartySummary, type Standing } from "../../../shared/standings";
import { primaryButton } from "../../components/styles";
import { Modal, PlayerIcon } from "../lobby/ui";

/** Normal mode's one shared score, as a filling bar. */
export function TeamMeter({ score, label = "Team score" }: { score: number | null; label?: string }) {
	return (
		<div className="w-full">
			<div className="flex items-baseline justify-between gap-3">
				<span className="text-sm text-white/70">{label}</span>
				<span className="font-display text-3xl text-brand tabular-nums">{score === null ? "–" : Math.round(score)}</span>
			</div>
			<div className="mt-1 h-3 overflow-hidden rounded-full bg-white/15">
				<div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${score ?? 0}%` }} />
			</div>
		</div>
	);
}

/** Party totals, highest first. */
export function Leaderboard({ standings, meId, size = "small" }: { standings: Standing[]; meId?: string; size?: "small" | "large" }) {
	const large = size === "large";
	return (
		<ol className="flex flex-col gap-2 text-left">
			{standings.map((s, rank) => (
				<li
					key={s.playerId}
					className={`flex items-center gap-3 rounded-xl px-2 py-1 ${s.playerId === meId ? "bg-white/10" : ""} ${large ? "text-xl" : ""}`}>
					<span className="w-5 text-center font-display text-white/70">{rank + 1}</span>
					<PlayerIcon player={s} size={large ? 32 : 24} />
					<span className="flex-1 truncate">{s.name}</span>
					{rank === 0 && <Crown size={large ? 20 : 16} className="text-sunny" />}
					<span className="text-sm text-white/50">
						{s.songs} {s.songs === 1 ? "song" : "songs"}
					</span>
					<span className={`w-14 text-right font-display text-brand tabular-nums ${large ? "text-2xl" : "text-lg"}`}>{s.points}</span>
				</li>
			))}
		</ol>
	);
}

/** The party so far: the leaderboard in Versus, the team average otherwise. */
export function PartyStandings({ room, meId }: { room: RoomState; meId?: string }) {
	const summary = partySummary(room);
	if (summary.songs === 0) return null;
	return (
		<section className="flex flex-col gap-2">
			<h2 className="text-3xl">{summary.versus ? "Leaderboard" : "Party score"}</h2>
			{summary.versus ? (
				<Leaderboard standings={summary.standings} meId={meId} />
			) : (
				<TeamMeter score={summary.teamAverage} label={`Team average over ${summary.songs} ${summary.songs === 1 ? "song" : "songs"}`} />
			)}
		</section>
	);
}

/** Shown once a party ends. */
export function PartyOverModal({ summary, onClose }: { summary: PartySummary; onClose: () => void }) {
	const winner = summary.standings[0];
	return (
		<Modal title="That's a wrap!" onClose={onClose}>
			<div className="flex flex-col gap-5">
				<p className="text-white/70">
					{summary.name}: {summary.songs} {summary.songs === 1 ? "song" : "songs"} sung.
				</p>
				{summary.versus && winner ? (
					<>
						<p className="flex items-center gap-2 text-xl">
							<Trophy size={22} className="text-sunny" />
							<span style={{ color: winner.color }} className="font-bold">
								{winner.name}
							</span>
							wins with {winner.points} points!
						</p>
						<Leaderboard standings={summary.standings} />
					</>
				) : (
					<TeamMeter score={summary.teamAverage} label="Team average" />
				)}
				<button type="button" onClick={onClose} className={`${primaryButton} self-center`}>
					Done
				</button>
			</div>
		</Modal>
	);
}
