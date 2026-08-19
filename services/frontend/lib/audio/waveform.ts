export interface WaveformBucket {
	min: number;
	max: number;
}

/**
 * Calculates the min/max envelope of audio samples downsampled to a target number of buckets (canvas pixels).
 * This ensures that signal peaks are not lost during rendering.
 */
export function calculateEnvelope(samples: Float32Array, bucketCount: number): WaveformBucket[] {
	if (bucketCount <= 0) return [];
	
	const bucketSize = samples.length / bucketCount;
	const envelope: WaveformBucket[] = [];

	for (let i = 0; i < bucketCount; i++) {
		const start = Math.floor(i * bucketSize);
		const end = Math.min(Math.floor((i + 1) * bucketSize), samples.length);

		let min = 0;
		let max = 0;

		if (start < end) {
			for (let j = start; j < end; j++) {
				const val = samples[j];
				if (val < min) min = val;
				if (val > max) max = val;
			}
		}

		envelope.push({ min, max });
	}

	return envelope;
}
