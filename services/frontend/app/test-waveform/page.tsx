"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";

// Dynamically import the LiveWaveform component to disable SSR for it
const LiveWaveform = dynamic(() => import("@/components/LiveWaveform"), {
	ssr: false,
	loading: () => (
		<div className="w-full h-[192px] bg-neutral-50 rounded-lg border border-neutral-100 flex items-center justify-center animate-pulse">
			<span className="text-sm text-neutral-400">Loading waveform visualizer...</span>
		</div>
	),
});

export default function WaveformTestPage() {
	const [isRecording, setIsRecording] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const handleWaveformError = (err: Error) => {
		setError(err.message || "Microphone access denied or error occurred");
	};

	return (
		<div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
			<div className="w-full max-w-2xl bg-white rounded-2xl border border-neutral-100 shadow-sm p-8 flex flex-col gap-6">
				{/* Header */}
				<div className="flex flex-col gap-2">
					<h1 className="text-xl font-semibold text-neutral-900">
						Live Voice Recording Waveform
					</h1>
					<p className="text-sm text-neutral-500">
						A production-ready live microphone visualizer built with Next.js, TypeScript, and WaveSurfer.js.
					</p>
				</div>

				{/* LiveWaveform Component Container */}
				<div className="w-full bg-neutral-50/50 rounded-xl p-4 border border-neutral-100/80">
					<LiveWaveform
						isRecording={isRecording}
						height={160}
						onError={handleWaveformError}
					/>
				</div>

				{/* Controls & Status */}
				<div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-2">
					{/* Status indicator */}
					<div className="flex items-center gap-2">
						<span
							className={`h-2.5 w-2.5 rounded-full transition-all duration-300 ${
								isRecording ? "bg-orange-500 animate-pulse" : "bg-neutral-300"
							}`}
						/>
						<span className="text-sm font-medium text-neutral-600">
							{isRecording ? "Listening to microphone..." : "Microphone inactive"}
						</span>
					</div>

					{/* Control Button */}
					<div className="flex items-center gap-3">
						{error && (
							<button
								onClick={() => setError(null)}
								className="text-xs text-red-500 underline hover:text-red-600"
							>
								Clear error
							</button>
						)}
						
						<button
							onClick={() => {
								setIsRecording(!isRecording);
								if (!isRecording) setError(null);
							}}
							className={`px-6 py-2.5 rounded-full font-medium text-sm transition-all shadow-sm flex items-center gap-2 ${
								isRecording
									? "bg-neutral-900 text-white hover:bg-neutral-800"
									: "bg-orange-500 text-white hover:bg-orange-600 shadow-[0_4px_12px_rgba(225,144,88,0.2)]"
							}`}
						>
							{isRecording ? (
								<>
									<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
										<rect x="4" y="4" width="16" height="16" rx="2" />
									</svg>
									Stop Recording
								</>
							) : (
								<>
									<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
										<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z M19 10v2a7 7 0 0 1-14 0v-2 M12 19v4 M8 23h8" />
									</svg>
									Start Recording
								</>
							)}
						</button>
					</div>
				</div>

				{/* Error message */}
				{error && (
					<div className="bg-red-50 text-red-600 border border-red-100 rounded-xl p-4 text-sm mt-2">
						<span className="font-semibold">Error:</span> {error}
					</div>
				)}

				{/* Implementation instructions / details */}
				<div className="border-t border-neutral-100 pt-6 flex flex-col gap-3">
					<h3 className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">
						Visual & Tech Specs
					</h3>
					<ul className="text-xs text-neutral-500 list-disc pl-4 flex flex-col gap-1.5">
						<li>
							Uses WaveSurfer.js <code className="bg-neutral-100 px-1 py-0.5 rounded text-neutral-800">RecordPlugin</code> to capture and display live input.
						</li>
						<li>
							Design parameters: <code className="bg-neutral-100 px-1 py-0.5 rounded text-neutral-800">barWidth: 3</code>, <code className="bg-neutral-100 px-1 py-0.5 rounded text-neutral-800">barGap: 3</code>, <code className="bg-neutral-100 px-1 py-0.5 rounded text-neutral-800">barRadius: 2</code>, and orange <code className="bg-neutral-100 px-1 py-0.5 rounded text-neutral-800">#E19058</code> color.
						</li>
						<li>
							Strictly client-side rendered using React refs to interact directly with the WaveSurfer canvas element, ensuring no React re-render overhead.
						</li>
						<li>
							Releases microphone tracks instantly on stop/unmount to turn off the hardware recording light.
						</li>
					</ul>
				</div>
			</div>
		</div>
	);
}
