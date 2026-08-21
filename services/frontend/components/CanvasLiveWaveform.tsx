import React, { useRef } from "react";
import { useLiveWaveform } from "../hooks/useLiveWaveform";

interface CanvasLiveWaveformProps {
	analyser: AnalyserNode | null;
	color?: string;
	className?: string;
}

export function CanvasLiveWaveform({ analyser, color = "#f97316", className }: CanvasLiveWaveformProps) {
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

export default CanvasLiveWaveform;
