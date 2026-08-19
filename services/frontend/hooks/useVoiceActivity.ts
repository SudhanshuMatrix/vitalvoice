import { useEffect, useState, useRef } from "react";
import { calculateRms } from "../lib/audio/analyzer";

export function useVoiceActivity(
	analyser: AnalyserNode | null,
	speechThreshold = 0.03,
	silenceThreshold = 0.015,
	silenceDebounceMs = 800
) {
	const [isSpeaking, setIsSpeaking] = useState(false);
	const speakingRef = useRef(false);
	const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);

	useEffect(() => {
		if (!analyser) {
			setIsSpeaking(false);
			speakingRef.current = false;
			return;
		}

		const dataArray = new Float32Array(analyser.fftSize);
		
		const interval = setInterval(() => {
			analyser.getFloatTimeDomainData(dataArray);
			const rms = calculateRms(dataArray);

			if (speakingRef.current) {
				if (rms < silenceThreshold) {
					// Start silence debounce timer if not already running
					if (!silenceTimeoutRef.current) {
						silenceTimeoutRef.current = setTimeout(() => {
							speakingRef.current = false;
							setIsSpeaking(false);
							console.log("[VAD] State: SILENCE");
						}, silenceDebounceMs);
					}
				} else {
					// Voice remains above silence threshold: reset debounce timer
					if (silenceTimeoutRef.current) {
						clearTimeout(silenceTimeoutRef.current);
						silenceTimeoutRef.current = null;
					}
				}
			} else {
				if (rms > speechThreshold) {
					if (silenceTimeoutRef.current) {
						clearTimeout(silenceTimeoutRef.current);
						silenceTimeoutRef.current = null;
					}
					speakingRef.current = true;
					setIsSpeaking(true);
					console.log("[VAD] State: SPEAKING");
				}
			}
		}, 50); // Checked at 20Hz (every 50ms)

		return () => {
			clearInterval(interval);
			if (silenceTimeoutRef.current) {
				clearTimeout(silenceTimeoutRef.current);
			}
		};
	}, [analyser, speechThreshold, silenceThreshold, silenceDebounceMs]);

	return isSpeaking;
}
