import React, { useRef } from "react";
import { useLiveWaveform } from "../hooks/useLiveWaveform";

interface AiWaveformProps {
	analyser: AnalyserNode | null;
	color?: string;
	className?: string;
}

export function AiWaveform({ analyser, color = "#3b82f6", className }: AiWaveformProps) {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	useLiveWaveform(analyser, canvasRef, color);

	return (
		<canvas
			ref={canvasRef}
			className={className}
			style={{ display: "block", width: "100%", height: "100%" }}
		/>
	);
}

export default AiWaveform;
