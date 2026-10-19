import { ArrowLeft } from "lucide-react";
import { overlayIconButton } from "./styles";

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
			className={`absolute top-4 left-4 z-10 ${overlayIconButton}`}>
			<ArrowLeft size={20} />
		</button>
	);
}

export default BackButton;
