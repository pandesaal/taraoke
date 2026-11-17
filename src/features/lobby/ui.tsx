// Small pieces shared by the host and phone party screens.
import { useEffect, type ReactNode } from "react";
import { Link } from "react-router";
import { Crown, X } from "lucide-react";
import type { Player } from "../../../shared/events";
import { panel, primaryButton, secondaryButton } from "../../components/styles";
import { Avatar } from "../account/Avatar";

/** A player's initial in their colour, or their account's picture. */
export function PlayerIcon({ player, size = 32 }: { player: Pick<Player, "name" | "color" | "account">; size?: number }) {
	if (player.account?.avatar)
		return <Avatar account={{ ...player.account, displayName: player.name }} size={size} />;
	return (
		<span
			aria-hidden
			className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-ink-950 uppercase"
			style={{ background: player.color, width: size, height: size, fontSize: size * 0.5 }}>
			{player.name.trim().charAt(0) || "?"}
		</span>
	);
}

/** Centered dialog over a dimmed page. Closes with Escape or a click outside. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 p-4 backdrop-blur-sm"
			onClick={onClose}>
			<div
				role="dialog"
				aria-modal
				aria-label={title}
				onClick={(event) => event.stopPropagation()}
				className={`${panel} relative w-full max-w-md animate-pop-in bg-ink-900 p-6`}>
				<button
					type="button"
					onClick={onClose}
					aria-label="Close"
					className="absolute top-3 right-3 cursor-pointer rounded-full p-2 text-white/50 transition hover:text-white">
					<X size={18} />
				</button>
				<h2 className="pr-8 text-3xl">{title}</h2>
				<div className="mt-4">{children}</div>
			</div>
		</div>
	);
}

/** Demo paywall: premium features aren't for sale in the prototype. */
export function PremiumPopup({
	feature,
	note,
	to = "/premium",
	onClose,
}: {
	feature: string;
	/** Instead of the Premium link, e.g. when it's someone else's account that needs it. */
	note?: string;
	/** Where the Premium page is in this part of the app. */
	to?: string;
	onClose: () => void;
}) {
	return (
		<Modal title="Tara-oke Premium" onClose={onClose}>
			<div className="flex flex-col items-center gap-4 text-center">
				<span className="flex size-14 items-center justify-center rounded-full bg-brand">
					<Crown size={28} />
				</span>
				<p className="text-lg">
					<span className="font-semibold">{feature}</span> is a Premium feature.
				</p>
				{note && <p className="text-sm text-white/60">{note}</p>}
				<div className="flex flex-wrap justify-center gap-3">
					{!note && (
						<Link to={to} onClick={onClose} className={primaryButton}>
							<Crown size={16} />
							See Premium
						</Link>
					)}
					<button type="button" onClick={onClose} className={secondaryButton}>
						Maybe later
					</button>
				</div>
			</div>
		</Modal>
	);
}

/** On/off switch like the Versus Mode toggle in the designs. */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (on: boolean) => void; label: string }) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			onClick={() => onChange(!checked)}
			className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition ${
				checked ? "bg-magenta" : "bg-white/20"
			}`}>
			<span
				className={`absolute size-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`}
			/>
		</button>
	);
}

/** "Are you sure?" before something that can't be undone, like ending the party. */
export function ConfirmModal({
	title,
	message,
	confirmLabel,
	onConfirm,
	onClose,
}: {
	title: string;
	message: ReactNode;
	confirmLabel: string;
	onConfirm: () => void;
	onClose: () => void;
}) {
	return (
		<Modal title={title} onClose={onClose}>
			<p className="text-white/80">{message}</p>
			<div className="mt-6 flex flex-wrap justify-end gap-3">
				<button type="button" onClick={onClose} className={secondaryButton}>
					Cancel
				</button>
				<button
					type="button"
					onClick={onConfirm}
					autoFocus
					className="inline-flex cursor-pointer items-center justify-center rounded-full bg-flame px-5 py-2 font-semibold transition hover:brightness-110">
					{confirmLabel}
				</button>
			</div>
		</Modal>
	);
}
