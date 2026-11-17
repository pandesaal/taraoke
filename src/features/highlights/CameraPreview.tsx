import { useEffect, useRef } from "react";

/** What the host's camera sees, mirrored like a selfie. */
export function CameraPreview({ stream, className = "" }: { stream: MediaStream; className?: string }) {
	const videoRef = useRef<HTMLVideoElement>(null);
	useEffect(() => {
		if (videoRef.current) videoRef.current.srcObject = stream;
	}, [stream]);
	return <video ref={videoRef} autoPlay muted playsInline className={`-scale-x-100 object-cover ${className}`} />;
}
