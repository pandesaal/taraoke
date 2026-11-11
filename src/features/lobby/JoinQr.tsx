// Shows the party-joining QR code on the Host Display (qrcode.react). It
// encodes the join link, which phones open with their own camera app.
import { QRCodeSVG } from "qrcode.react";
import { TriangleAlert } from "lucide-react";
import logo from "../../assets/logo.png";
import { isLocalOnlyOrigin } from "../../lib/device";

interface JoinQrProps {
	url: string;
	pin: string;
	/** Width of the QR code in px. */
	size?: number;
	className?: string;
}

export function JoinQr({ url, pin, size = 200, className = "" }: JoinQrProps) {
	return (
		<div className={`flex flex-col items-center gap-3 text-center ${className}`}>
			<div className="rounded-2xl bg-white p-3 shadow-xl shadow-black/30">
				<QRCodeSVG
					value={url}
					size={size}
					level="H"
					marginSize={0}
					title={`Join link: ${url}`}
					imageSettings={{ src: logo, height: size * 0.2, width: size * 0.2, excavate: true }}
				/>
			</div>
			<p className="text-sm text-white/70">
				Scan to join, or enter PIN{" "}
				<span className="font-mono text-lg font-bold tracking-widest text-white">{pin}</span>
			</p>
			{isLocalOnlyOrigin() && (
				<p className="flex max-w-xs items-start gap-1.5 text-left text-xs text-orange">
					<TriangleAlert size={14} className="mt-0.5 shrink-0" />
					This link points to localhost, which phones can't open. Open the app from this computer's network
					address (npm run dev -- --host) or an HTTPS tunnel, or set VITE_PUBLIC_URL.
				</p>
			)}
		</div>
	);
}
