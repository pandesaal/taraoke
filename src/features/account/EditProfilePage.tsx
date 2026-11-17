// Edit your name and picture. Used under the profile routes as "edit".
import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { Check, ImageUp, Loader2 } from "lucide-react";
import { AVATAR_SIZE, DISPLAY_NAME_MAX_LENGTH } from "../../../shared/accounts";
import { primaryButton, secondaryButton, textField } from "../../components/styles";
import { Avatar } from "./Avatar";
import { AVATAR_PRESETS } from "./avatarPresets";
import { shrinkImage } from "./shrinkImage";
import { useAccount } from "./useAccount";

export function EditProfilePage() {
	const { account, update, uploadAvatar } = useAccount();
	const navigate = useNavigate();
	// Null until edited, so it starts as the account's name even if that loads after this page.
	const [edited, setName] = useState<string | null>(null);
	// A new photo (shrunk, with a preview URL) or a preset key, until saved.
	const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
	const [preset, setPreset] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const fileRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (photo) return () => URL.revokeObjectURL(photo.url);
	}, [photo]);

	if (account === undefined) return <Loader2 size={28} className="mx-auto mt-16 animate-spin text-white/50" />;
	if (!account) return <Navigate to="../../account" relative="path" replace />;

	const name = edited ?? account.displayName;
	const back = () => navigate("..", { relative: "path" });
	const draft = { ...account, displayName: name || account.displayName, avatar: preset ? `preset:${preset}` : account.avatar };

	const pickPhoto = async (file: File | undefined) => {
		if (!file) return;
		try {
			const blob = await shrinkImage(file, AVATAR_SIZE);
			setPhoto({ blob, url: URL.createObjectURL(blob) });
			setPreset(null);
			setError(null);
		} catch {
			setError("Couldn't read that photo. Try another one.");
		}
	};

	const save = async () => {
		setBusy(true);
		setError(null);
		try {
			if (photo) await uploadAvatar(photo.blob);
			await update({ displayName: name, ...(preset ? { avatar: `preset:${preset}` } : {}) });
			back();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			setBusy(false);
		}
	};

	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6">
			<h1 className="text-5xl">Edit Profile</h1>

			<section className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
				{photo ? (
					<img src={photo.url} alt="" className="size-28 rounded-full object-cover ring-2 ring-white/20" />
				) : (
					<Avatar account={draft} size={112} className="ring-2 ring-white/20" />
				)}
				<div className="flex flex-1 flex-col gap-3">
					<button type="button" onClick={() => fileRef.current?.click()} className={`${secondaryButton} self-start`}>
						<ImageUp size={16} /> Upload photo
					</button>
					<input
						ref={fileRef}
						type="file"
						accept="image/*"
						hidden
						onChange={(event) => void pickPhoto(event.target.files?.[0])}
					/>
					<p className="text-sm text-white/60">Or pick one:</p>
					<ul className="flex flex-wrap gap-2">
						{AVATAR_PRESETS.map((option) => {
							const chosen = preset === option.key || (!preset && !photo && account.avatar === `preset:${option.key}`);
							return (
								<li key={option.key}>
									<button
										type="button"
										onClick={() => {
											setPreset(option.key);
											setPhoto(null);
										}}
										aria-label={`Use avatar ${option.key}`}
										aria-pressed={chosen}
										className={`relative cursor-pointer rounded-full ring-2 transition ${chosen ? "ring-magenta" : "ring-transparent hover:ring-white/40"}`}>
										<Avatar account={{ ...draft, avatar: `preset:${option.key}` }} size={44} />
										{chosen && (
											<Check size={14} strokeWidth={3} className="absolute -right-1 -bottom-1 rounded-full bg-magenta p-0.5" />
										)}
									</button>
								</li>
							);
						})}
					</ul>
				</div>
			</section>

			<label className="flex max-w-sm flex-col gap-1.5">
				<span className="text-sm">Display name</span>
				<input
					value={name}
					onChange={(event) => setName(event.target.value)}
					maxLength={DISPLAY_NAME_MAX_LENGTH}
					className={textField}
				/>
			</label>

			{error && <p className="text-pink">{error}</p>}
			<div className="flex justify-center gap-3">
				<button type="button" onClick={back} className={secondaryButton}>
					Cancel
				</button>
				<button type="button" onClick={() => void save()} disabled={busy || !name.trim()} className={primaryButton}>
					{busy && <Loader2 size={16} className="animate-spin" />}
					Save Changes
				</button>
			</div>
		</main>
	);
}
