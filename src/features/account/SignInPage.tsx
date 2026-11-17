// Sign in, or create an account. Used under /account, /host/party/account and /party/account.
import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router";
import { Loader2 } from "lucide-react";
import { DISPLAY_NAME_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../../../shared/accounts";
import { panel, primaryButton, secondaryButton, textField } from "../../components/styles";
import { useAccount } from "./useAccount";
import { SERVER_URL } from "../../lib/serverUrl";

export function SignInPage() {
	const { account, signIn, signUp } = useAccount();
	// Where to go once signed in, e.g. back to the mic after "Save my scores".
	const location = useLocation();
	const back = (location.state as { back?: string } | null)?.back;
	const [params] = useSearchParams();
	const [google, setGoogle] = useState(false);
	const [creating, setCreating] = useState(false);
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [displayName, setDisplayName] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		fetch(`${SERVER_URL}/api/account/config`)
			.then((r) => r.json())
			.then((config) => setGoogle(Boolean(config.google)), () => {});
	}, []);

	if (account === undefined) return <Loader2 size={28} className="mx-auto mt-16 animate-spin text-white/50" />;
	if (account) return back ? <Navigate to={back} replace /> : <Navigate to="../profile" relative="path" replace />;

	const shownError = error ?? (params.get("error") === "google" ? "Couldn't sign in with Google. Try again." : null);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setBusy(true);
		setError(null);
		try {
			if (creating) await signUp(username, password, displayName);
			else await signIn(username, password);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-10">
			<h1 className="text-center text-5xl">{creating ? "Create account" : "Sign in"}</h1>
			<form onSubmit={(event) => void submit(event)} className={`${panel} flex flex-col gap-4 p-6`}>
				<label className="flex flex-col gap-1.5">
					<span className="text-sm">Username</span>
					<input
						value={username}
						onChange={(event) => setUsername(event.target.value)}
						autoComplete="username"
						autoCapitalize="none"
						required
						className={textField}
					/>
				</label>
				{creating && (
					<label className="flex flex-col gap-1.5">
						<span className="text-sm">Display name (optional)</span>
						<input
							value={displayName}
							onChange={(event) => setDisplayName(event.target.value)}
							maxLength={DISPLAY_NAME_MAX_LENGTH}
							autoComplete="nickname"
							className={textField}
						/>
					</label>
				)}
				<label className="flex flex-col gap-1.5">
					<span className="text-sm">Password</span>
					<input
						type="password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						autoComplete={creating ? "new-password" : "current-password"}
						minLength={creating ? PASSWORD_MIN_LENGTH : undefined}
						required
						className={textField}
					/>
				</label>
				{shownError && <p className="text-sm text-pink">{shownError}</p>}
				<button type="submit" disabled={busy} className={`${primaryButton} mt-2`}>
					{busy && <Loader2 size={16} className="animate-spin" />}
					{creating ? "Create account" : "Sign in"}
				</button>
			</form>
			{google && (
				<a
					// Google sends people back here signed in: to `back`, or this context's profile.
					href={`${SERVER_URL}/api/account/google/start?back=${encodeURIComponent(back ?? location.pathname.replace(/account$/, "profile"))}`}
					className={`${secondaryButton} w-full py-2.5`}>
					<span aria-hidden className="font-bold">G</span> Continue with Google
				</a>
			)}
			<p className="text-center text-white/70">
				{creating ? "Already have an account?" : "New here?"}{" "}
				<button
					type="button"
					onClick={() => {
						setCreating((value) => !value);
						setError(null);
					}}
					className="cursor-pointer font-semibold text-orange hover:underline">
					{creating ? "Sign in" : "Create an account"}
				</button>
			</p>
			<p className="text-center text-sm text-white/50">
				{back
					? "Your scores from this party so far are saved too."
					: "Accounts are optional: you can still join parties without one."}
			</p>
		</main>
	);
}
