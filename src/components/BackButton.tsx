import { ArrowLeft } from "lucide-react";

interface BackButtonProps {
	pause?: () => void;
	onExit?: () => void;
}

function BackButton({ pause, onExit }: BackButtonProps) {
	return (
		<button
			type="button"
			onClick={() => {
				pause?.();
				onExit?.();
			}}
			aria-label="Back"
			className="absolute top-4 left-4 z-10 cursor-pointer rounded-full bg-black/40 p-3 text-white/60 hover:bg-black/60 hover:text-white">
			<ArrowLeft size={20} />
		</button>
	);
}

export default BackButton;
