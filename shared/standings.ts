// Party totals, shared by the screens and the server (which sends them when a party ends).
import type { RoomState, SongScore } from "./events.ts";

export interface Standing {
	playerId: string;
	name: string;
	color: string;
	/** Sum of their song scores. */
	points: number;
	/** Songs they sang. */
	songs: number;
}

export interface PartySummary {
	name: string;
	versus: boolean;
	/** Highest points first. */
	standings: Standing[];
	/** Songs anyone sang. */
	songs: number;
	/** Average team score over those songs (Normal mode). */
	teamAverage: number | null;
}

/** One shared score: the average over singers who actually sang. */
export function teamScore(scores: Pick<SongScore, "score" | "sang">[]): number | null {
	const sang = scores.filter((s) => s.sang);
	return sang.length ? Math.round(sang.reduce((sum, s) => sum + s.score, 0) / sang.length) : null;
}

export function partySummary(state: RoomState): PartySummary {
	const totals = new Map<string, Standing>();
	const teams: number[] = [];
	for (const result of state.results) {
		const team = teamScore(result.scores);
		if (team !== null) teams.push(team);
		for (const score of result.scores) {
			const player = state.players.find((p) => p.id === score.playerId);
			if (!score.sang || !player) continue;
			const standing = totals.get(player.id) ?? { playerId: player.id, name: player.name, color: player.color, points: 0, songs: 0 };
			standing.points += score.score;
			standing.songs += 1;
			totals.set(player.id, standing);
		}
	}
	return {
		name: state.name,
		versus: state.versus,
		standings: [...totals.values()].sort((a, b) => b.points - a.points),
		songs: teams.length,
		teamAverage: teams.length ? Math.round(teams.reduce((sum, t) => sum + t, 0) / teams.length) : null,
	};
}
