export interface AudioFeatures {
	rms: number;
	peak: number;
	zcr: number;
	pitchHz: number | null;
	pitchConfidence: number;
	clippingRatio: number;
	noiseEstimate: number;
	isSilence: boolean;
}

export interface PauseMetrics {
	pauseCount: number;
	averagePauseMs: number;
	longestPauseMs: number;
}

export type QualityState = "excellent" | "good" | "poor" | "too_quiet" | "too_noisy" | "clipping" | "no_signal";

export interface QualityReport {
	quality: QualityState;
	rms: number;
	peak: number;
	clippingRatio: number;
	noiseEstimate: number;
	speechDetected: boolean;
}

/**
 * Calculates Root Mean Square (RMS) energy.
 */
export function calculateRms(samples: Float32Array): number {
	if (samples.length === 0) return 0;
	let sum = 0;
	for (let i = 0; i < samples.length; i++) {
		sum += samples[i] * samples[i];
	}
	return Math.sqrt(sum / samples.length);
}

/**
 * Calculates Zero Crossing Rate.
 */
export function calculateZcr(samples: Float32Array): number {
	if (samples.length <= 1) return 0;
	let crossings = 0;
	for (let i = 1; i < samples.length; i++) {
		if ((samples[i] >= 0 && samples[i - 1] < 0) || (samples[i] < 0 && samples[i - 1] >= 0)) {
			crossings++;
		}
	}
	return crossings / (samples.length - 1);
}

/**
 * Estimates the proportion of samples clipping (exceeding a threshold).
 */
export function calculateClippingRatio(samples: Float32Array, threshold = 0.98): number {
	if (samples.length === 0) return 0;
	let count = 0;
	for (let i = 0; i < samples.length; i++) {
		if (Math.abs(samples[i]) >= threshold) {
			count++;
		}
	}
	return count / samples.length;
}

/**
 * Basic pitch estimation using normalized autocorrelation.
 */
export function estimatePitch(samples: Float32Array, sampleRate: number): { pitchHz: number | null; confidence: number } {
	const rms = calculateRms(samples);
	if (rms < 0.005) {
		return { pitchHz: null, confidence: 0 };
	}

	const minFreq = 60;
	const maxFreq = 400;
	const maxPeriod = Math.round(sampleRate / minFreq);
	const minPeriod = Math.round(sampleRate / maxFreq);

	let bestR = -1;
	let bestPeriod = -1;

	// Loop over expected lags
	for (let period = minPeriod; period <= maxPeriod; period++) {
		let r = 0;
		let sumSq1 = 0;
		let sumSq2 = 0;
		for (let i = 0; i < samples.length - period; i++) {
			r += samples[i] * samples[i + period];
			sumSq1 += samples[i] * samples[i];
			sumSq2 += samples[i + period] * samples[i + period];
		}
		const norm = Math.sqrt(sumSq1 * sumSq2);
		if (norm > 0) {
			r = r / norm;
		}
		if (r > bestR) {
			bestR = r;
			bestPeriod = period;
		}
	}

	// Only report pitch when there is a strong harmonic relationship
	if (bestR > 0.6 && bestPeriod > 0) {
		const pitchHz = sampleRate / bestPeriod;
		return { pitchHz, confidence: bestR };
	}

	return { pitchHz: null, confidence: bestR };
}

/**
 * Evaluates the overall signal quality.
 */
export function evaluateQuality(
	rms: number,
	peak: number,
	clippingRatio: number,
	noiseEstimate: number,
	speechDetected: boolean
): QualityReport {
	let quality: QualityState = "good";

	if (peak < 0.001) {
		quality = "no_signal";
	} else if (clippingRatio > 0.05) {
		quality = "clipping";
	} else if (rms < 0.01 && speechDetected) {
		quality = "too_quiet";
	} else if (noiseEstimate > 0.25) {
		quality = "too_noisy";
	} else if (rms < 0.03) {
		quality = "poor";
	} else if (rms > 0.1 && clippingRatio < 0.005) {
		quality = "excellent";
	}

	return {
		quality,
		rms,
		peak,
		clippingRatio,
		noiseEstimate,
		speechDetected,
	};
}
