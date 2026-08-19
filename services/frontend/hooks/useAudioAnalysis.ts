import { useEffect, useState, useRef } from "react";
import { calculateRms, calculateZcr, calculateClippingRatio, estimatePitch, evaluateQuality, QualityReport } from "../lib/audio/analyzer";

export interface AudioAnalysisResult {
	qualityReport: QualityReport;
	pitchHz: number | null;
	pitchConfidence: number;
	emotion: string;
	emotionConfidence: number;
	arousal: number;
	valence: number;
	dominance: number;
}

// Convert Float32Array samples to 16-bit 16kHz PCM WAV Blob
function bufferToWav(buffer: Float32Array, sampleRate = 16000): Blob {
	const bufferLength = buffer.length;
	const wavBuffer = new ArrayBuffer(44 + bufferLength * 2);
	const view = new DataView(wavBuffer);

	const writeString = (view: DataView, offset: number, string: string) => {
		for (let i = 0; i < string.length; i++) {
			view.setUint8(offset + i, string.charCodeAt(i));
		}
	};

	writeString(view, 0, "RIFF");
	view.setUint32(4, 36 + bufferLength * 2, true);
	writeString(view, 8, "WAVE");
	writeString(view, 12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	writeString(view, 36, "data");
	view.setUint32(40, bufferLength * 2, true);

	let offset = 44;
	for (let i = 0; i < bufferLength; i++, offset += 2) {
		const s = Math.max(-1, Math.min(1, buffer[i]));
		view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
	}

	return new Blob([view], { type: "audio/wav" });
}

export function useAudioAnalysis(
	analyser: AnalyserNode | null,
	isSpeaking: boolean,
	onAnalysis: (result: AudioAnalysisResult) => void,
	windowDurationSec = 3.0
) {
	const [realtimeRms, setRealtimeRms] = useState(0);
	const [qualityStatus, setQualityStatus] = useState<string>("good");
	const sampleRate = analyser?.context.sampleRate || 16000;
	
	// Buffers for storing rolling audio samples
	const audioBufferRef = useRef<Float32Array[]>([]);
	const accumulatedLengthRef = useRef(0);
	const maxAccumulatedSamples = windowDurationSec * sampleRate;

	useEffect(() => {
		if (!analyser) return;

		const dataArray = new Float32Array(analyser.fftSize);
		
		const interval = setInterval(async () => {
			analyser.getFloatTimeDomainData(dataArray);

			// Calculate fast real-time features locally at 10Hz
			const rms = calculateRms(dataArray);
			const zcr = calculateZcr(dataArray);
			const clipping = calculateClippingRatio(dataArray);
			const peak = dataArray.reduce((acc, val) => Math.max(acc, Math.abs(val)), 0);
			const noiseEst = zcr * 0.2; // Quick approximation for noise

			setRealtimeRms(rms);

			// Evaluate microphone signal quality
			const qualityReport = evaluateQuality(rms, peak, clipping, noiseEst, isSpeaking);
			setQualityStatus(qualityReport.quality);

			// Buffer samples if user is speaking
			if (isSpeaking) {
				audioBufferRef.current.push(new Float32Array(dataArray));
				accumulatedLengthRef.current += dataArray.length;

				// Once we hit the window size, run deep analysis
				if (accumulatedLengthRef.current >= maxAccumulatedSamples) {
					await triggerDeepAnalysis(qualityReport);
				}
			}
		}, 100); // 10Hz updates

		return () => {
			clearInterval(interval);
		};
	}, [analyser, isSpeaking, maxAccumulatedSamples]);

	// Trigger deep analysis when user stops speaking
	useEffect(() => {
		if (!isSpeaking && accumulatedLengthRef.current > 1000) {
			const rms = calculateRms(dataArraySample());
			const peak = 0.5;
			const q = evaluateQuality(rms, peak, 0, 0.05, false);
			triggerDeepAnalysis(q);
		}
	}, [isSpeaking]);

	const dataArraySample = (): Float32Array => {
		const totalLength = accumulatedLengthRef.current;
		const samples = new Float32Array(totalLength);
		let offset = 0;
		for (const chunk of audioBufferRef.current) {
			samples.set(chunk, offset);
			offset += chunk.length;
		}
		return samples;
	};

	const triggerDeepAnalysis = async (qualityReport: QualityReport) => {
		if (accumulatedLengthRef.current === 0) return;

		const samples = dataArraySample();
		// Reset rolling buffer
		audioBufferRef.current = [];
		accumulatedLengthRef.current = 0;

		// Perform local pitch estimation
		const { pitchHz, confidence: pitchConfidence } = estimatePitch(samples, sampleRate);

		// Call Python backend endpoint for HuggingFace emotion analysis
		try {
			const wavBlob = bufferToWav(samples, sampleRate);
			const formData = new FormData();
			formData.append("audio", wavBlob, "checkup.wav");

			const resp = await fetch("/api/audio-analysis/checkup", {
				method: "POST",
				body: formData,
			});

			if (resp.ok) {
				const data = await resp.json();
				onAnalysis({
					qualityReport,
					pitchHz,
					pitchConfidence,
					emotion: data.emotion,
					emotionConfidence: data.confidence,
					arousal: data.arousal,
					valence: data.valence,
					dominance: data.dominance,
				});
			}
		} catch (err) {
			console.error("[useAudioAnalysis] Deep analysis request failed", err);
			// Fallback with neutral defaults on failure
			onAnalysis({
				qualityReport,
				pitchHz,
				pitchConfidence,
				emotion: "neutral",
				emotionConfidence: 0.5,
				arousal: 0.5,
				valence: 0.5,
				dominance: 0.5,
			});
		}
	};

	return {
		realtimeRms,
		qualityStatus,
	};
}
