import { useEffect } from "react";
import { calculateEnvelope } from "../lib/audio/waveform";

export function useLiveWaveform(
	analyser: AnalyserNode | null,
	canvasRef: React.RefObject<HTMLCanvasElement | null>,
	color = "#f97316"
) {
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas || !analyser) return;

		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let animationId: number;
		const fftSize = analyser.fftSize;
		const dataArray = new Float32Array(fftSize);

		// Handle high DPI displays nicely and dynamically
		const resizeObserver = new ResizeObserver((entries) => {
			for (const entry of entries) {
				const { width, height } = entry.contentRect;
				const dpr = window.devicePixelRatio || 1;
				canvas.width = width * dpr;
				canvas.height = height * dpr;
				ctx.scale(dpr, dpr);
			}
		});
		resizeObserver.observe(canvas);

		const draw = () => {
			animationId = requestAnimationFrame(draw);

			analyser.getFloatTimeDomainData(dataArray);

			const dpr = window.devicePixelRatio || 1;
			const width = canvas.width / dpr;
			const height = canvas.height / dpr;

			ctx.clearRect(0, 0, width, height);

			if (width === 0 || height === 0) return;

			// Draw 1 bar per 4 horizontal pixels
			const barWidth = 2.5;
			const barGap = 1.5;
			const barTotalWidth = barWidth + barGap;
			const bucketCount = Math.floor(width / barTotalWidth);
			
			const envelope = calculateEnvelope(dataArray, bucketCount);

			ctx.lineWidth = barWidth;
			ctx.lineCap = "round";
			ctx.strokeStyle = color;

			const middle = height / 2;

			for (let i = 0; i < envelope.length; i++) {
				const { min, max } = envelope[i];
				
				// Capture the maximum excursion in this bucket range
				const excursion = Math.max(Math.abs(min), Math.abs(max));
				const amplitude = Math.max(3, excursion * (height * 0.85)); // Guarantee at least a tiny dot for silence

				const x = i * barTotalWidth + barTotalWidth / 2;
				const yStart = middle - amplitude / 2;
				const yEnd = middle + amplitude / 2;

				ctx.beginPath();
				ctx.moveTo(x, yStart);
				ctx.lineTo(x, yEnd);
				ctx.stroke();
			}

			// Draw clean centerline
			ctx.lineWidth = 1;
			ctx.strokeStyle = "rgba(229, 231, 235, 0.7)"; // gray-200
			ctx.beginPath();
			ctx.moveTo(0, middle);
			ctx.lineTo(width, middle);
			ctx.stroke();
		};

		draw();

		return () => {
			cancelAnimationFrame(animationId);
			resizeObserver.disconnect();
		};
	}, [analyser, canvasRef, color]);
}
