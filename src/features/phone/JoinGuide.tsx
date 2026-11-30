// Three cards on a phone's first join: how the mic works, watching the TV, and the range check.
import { useState } from "react";
import { primaryButton, secondaryButton } from "../../components/styles";
import { Modal } from "../lobby/ui";
import { RangeCheck } from "./RangeCheck";
import { useVoiceRange } from "./useVoiceRange";
import { markJoinGuideSeen } from "./joinGuideSeen";
import { HOW_TO_PLAY } from "./howToPlay";


const CARDS = HOW_TO_PLAY;

export function JoinGuide({ onClose }: { onClose: () => void }) {
	const [card, setCard] = useState(0);
	const [, setRange] = useVoiceRange();
	const done = () => {
		markJoinGuideSeen();
		onClose();
	};
	const last = card === CARDS.length - 1;

	return (
		<Modal title="How to play" onClose={done}>
			<p className="text-sm text-white/50">
				{card + 1} of {CARDS.length}
			</p>
			<p className="mt-2 text-xl">{CARDS[card]}</p>
			{last ? (
				<div className="mt-5">
					<RangeCheck
						onDone={(range) => {
							setRange(range);
							done();
						}}
						onSkip={done}
						intro={false}
					/>
				</div>
			) : (
				<div className="mt-6 flex justify-end gap-3">
					<button type="button" onClick={done} className={secondaryButton}>
						Skip
					</button>
					<button type="button" onClick={() => setCard(card + 1)} className={primaryButton}>
						Next
					</button>
				</div>
			)}
		</Modal>
	);
}
