// An account's picture: their photo, a preset, or their initial in a colour.
import type { Account } from "../../../shared/accounts";
import { presetFor } from "./avatarPresets";
import { avatarUrl } from "./useAccount";

const DEFAULT_COLOR = "#fe27d6";

export function Avatar({
	account,
	size = 40,
	className = "",
}: {
	account: Pick<Account, "id" | "displayName" | "avatar" | "avatarVersion">;
	size?: number;
	className?: string;
}) {
	const preset = presetFor(account.avatar);
	const style = { width: size, height: size };
	const image = account.avatar === "upload" ? avatarUrl(account) : preset?.url;
	if (image) return <img src={image} alt="" style={style} className={`shrink-0 rounded-full object-cover ${className}`} />;
	return (
		<span
			aria-hidden
			style={{ ...style, background: preset?.color ?? DEFAULT_COLOR, fontSize: size * 0.45 }}
			className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-ink-950 uppercase ${className}`}>
			{account.displayName.trim().charAt(0) || "?"}
		</span>
	);
}
