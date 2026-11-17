// Sign in, or create an account. Used under /account, /host/party/account and /party/account.
import { useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router";
import { Loader2 } from "lucide-react";
import { DISPLAY_NAME_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../../../shared/accounts";
import { panel, primaryButton, textField } from "../../components/styles";
import { useAccount } from "./useAccount";

export function SignInPage() {
	const { account, signIn, signUp } = useAccount();
	// Where to go once signed in, e.g. back to the mic after "Save my scores".
	const back = (useLocation().state as { back?: string } | null)?.back;
	const [creating, setCreating] = useState(false);
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [displayName, setDisplayName] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	if (account === undefined) return <Loader2 size={28} className="mx-auto mt-16 animate-spin text-white/50" />;
	if (account) return back ? <Navigate to={back} replace /> : <Navigate to="../profile" relative="path" replace />;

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
				{error && <p className="text-sm text-pink">{error}</p>}
				<button type="submit" disabled={busy} className={`${primaryButton} mt-2`}>
					{busy && <Loader2 size={16} className="animate-spin" />}
					{creating ? "Create account" : "Sign in"}
				</button>
			</form>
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
