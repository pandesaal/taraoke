import { useMemo } from "react";
import type { Line } from "lrc-file-parser";
import type { RoomState } from "../../../shared/events";
import { dealParts, type Part } from "./parts";

/** Who sings each of `lines` for the song on stage, or null if there's no lineup for it. */
export function useParts(lines: Line[], room: RoomState | null, queueItemId: string | undefined): Part[] | null {
	const lineup = room?.lineup?.queueItemId === queueItemId ? room?.lineup : null;
	// Keyed on the value: the room state is a new object on every update.
	const singers = lineup?.singers.join(",");
	return useMemo(
		() => (singers === undefined ? null : dealParts(lines, { singers: singers ? singers.split(",") : [] })),
		[lines, singers],
	);
}
