// Heart for adding a song to your favourites. Hidden when signed out.
import { Heart } from "lucide-react";
import { useAccount } from "./useAccount";

export function FavoriteButton({ songId, title }: { songId: string; title: string }) {
	const { account, toggleFavorite } = useAccount();
	if (!account) return null;
	const on = account.favorites.includes(songId);
	return (
		<button
			type="button"
			onClick={() => void toggleFavorite(songId).catch(() => {})}
			aria-pressed={on}
			aria-label={on ? `Remove ${title} from favourites` : `Add ${title} to favourites`}
			title={on ? "Remove from favourites" : "Add to favourites"}
			className="cursor-pointer rounded-full p-2 text-pink transition hover:bg-pink/10">
			<Heart size={20} strokeWidth={2.5} fill={on ? "currentColor" : "none"} />
		</button>
	);
}
