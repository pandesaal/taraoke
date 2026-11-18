// Upload a song's cover, for when iTunes didn't find one (or found the wrong one).
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { COVER_MAX_BYTES, COVER_TYPES, hasCover } from "../../../shared/songs";
import { SongCover } from "../../components/SongCover";
import { uploadCover, type StoredSong } from "../../songs/library";

export function CoverPicker({ song, onChange }: { song: StoredSong; onChange: (song: StoredSong) => void }) {
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// The new image, shown at once (the cover's URL doesn't change).
	const [preview, setPreview] = useState<string | null>(null);
	useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

	const pick = async (file: File | undefined) => {
		if (!file) return;
		setError(null);
		if (!COVER_TYPES.includes(file.type)) return setError("Pick a JPEG, PNG or WebP image.");
		if (file.size > COVER_MAX_BYTES) return setError("That image is over 5 MB.");
		setBusy(true);
		try {
			onChange(await uploadCover(song.id, file));
			setPreview(URL.createObjectURL(file));
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="flex items-center gap-3">
			<button
				type="button"
				onClick={() => input.current?.click()}
				disabled={busy}
				aria-label={hasCover(song) ? "Change cover" : "Add a cover"}
				className="group relative size-16 shrink-0 cursor-pointer overflow-hidden rounded-xl">
				{preview ? (
					<img src={preview} alt="" className="size-full object-cover" />
				) : (
					<SongCover songId={song.id} hasCover={hasCover(song)} iconSize={24} className="size-full" />
				)}
				<span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
					{busy ? <Loader2 size={22} className="animate-spin" /> : <ImagePlus size={22} />}
				</span>
			</button>
			<div className="flex flex-col items-start text-sm">
				<button
					type="button"
					onClick={() => input.current?.click()}
					disabled={busy}
					className="cursor-pointer font-semibold text-orange hover:underline">
					{busy ? "Uploading…" : hasCover(song) ? "Change cover" : "Add a cover"}
				</button>
				{error ? (
					<span className="text-flame">{error}</span>
				) : (
					!hasCover(song) && <span className="text-white/50">No album cover was found.</span>
				)}
			</div>
			<input
				ref={input}
				type="file"
				accept={COVER_TYPES.join(",")}
				hidden
				onChange={(event) => {
					void pick(event.target.files?.[0]);
					event.target.value = "";
				}}
			/>
		</div>
	);
}
