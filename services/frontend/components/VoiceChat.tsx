import React, { useState, useEffect, useRef, useCallback } from "react";
import { useMicrophone } from "../hooks/useMicrophone";
import { useVoiceActivity } from "../hooks/useVoiceActivity";
import { useAudioAnalysis, AudioAnalysisResult } from "../hooks/useAudioAnalysis";
import { useGeminiLive } from "../hooks/useGeminiLive";
import CanvasLiveWaveform from "./CanvasLiveWaveform";
import LiveWaveform from "./LiveWaveform";
import AiWaveform from "./AiWaveform";
import { cn } from "@/lib/utils";

interface VoiceChatProps {
	mode: "patient" | "doctor";
	roomId: string;
	patientToken?: string;
	onTranscript?: (role: "user" | "assistant", text: string) => void;
	className?: string;
	language?: string;
}

export function VoiceChat({
	mode,
	roomId,
	patientToken,
	onTranscript,
	className,
	language = "en",
}: VoiceChatProps) {
	const { session, start, stop, isActive } = useMicrophone();
	const isSpeaking = useVoiceActivity(session?.analyser || null);
	
	const [recordingTime, setRecordingTime] = useState(0);
	const timerRef = useRef<NodeJS.Timeout | null>(null);

	const [emotionReport, setEmotionReport] = useState<AudioAnalysisResult | null>(null);

	// Handle local and deep audio analysis (including quality checks)
	const { realtimeRms, qualityStatus } = useAudioAnalysis(
		session?.analyser || null,
		isSpeaking,
		(result) => {
			setEmotionReport(result);
			console.log(`[VoiceChat] Deep Analysis Result:`, result);
		}
	);

	// Callback when Gemini Live sends a transcript chunk/event
	const handleTranscriptReceived = useCallback(
		(role: "user" | "assistant", text: string) => {
			if (onTranscript) {
				onTranscript(role, text);
			}
		},
		[onTranscript]
	);

	// Primary Gemini Live Voice Session Hook
	const gemini = useGeminiLive({
		session,
		role: mode === "patient" ? "patient" : "clinician",
		roomId,
		isSpeaking,
		onTranscript: handleTranscriptReceived,
		language,
	});

	// Manage Recording Timer
	useEffect(() => {
		if (isActive) {
			setRecordingTime(0);
			timerRef.current = setInterval(() => {
				setRecordingTime((t) => t + 1);
			}, 1000);
		} else {
			if (timerRef.current) {
				clearInterval(timerRef.current);
				timerRef.current = null;
			}
			setRecordingTime(0);
		}

		return () => {
			if (timerRef.current) {
				clearInterval(timerRef.current);
			}
		};
	}, [isActive]);

	const toggleSession = async () => {
		if (isActive) {
			gemini.disconnect();
			stop();
		} else {
			try {
				const activeSession = await start();
				// Immediately connect to Gemini Live proxy websocket
				setTimeout(() => {
					gemini.connect();
				}, 100);
			} catch (err) {
				console.error("Failed to start voice session", err);
				alert("Microphone access is required for voice assistant.");
			}
		}
	};

	// Format recording duration (e.g. 00:08)
	const formatTime = (sec: number) => {
		const mins = Math.floor(sec / 60);
		const secs = sec % 60;
		return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
	};

	// Determine if AI is currently playing voice
	const isAiResponding = gemini.status === "connected" && !isSpeaking;

	return (
		<div className={cn("w-full bg-white border border-neutral-200/80 rounded-2xl p-4 shadow-sm flex flex-col gap-3", className)}>
			{/* Status Bar */}
			<div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-neutral-400">
				<div className="flex items-center gap-1.5">
					<span
						className={cn(
							"h-1.5 w-1.5 rounded-full",
							gemini.status === "connected" ? "bg-emerald-500 tv-pulse-dot" : "bg-neutral-300"
						)}
					/>
					<span>
						{gemini.status === "connecting"
							? "Connecting Gemini Live..."
							: gemini.status === "connected"
							? isSpeaking
								? "Listening..."
								: "AI Speaking..."
							: "Voice Assistant Ready"}
					</span>
				</div>
				{isActive && (
					<div className="flex items-center gap-3">
						{qualityStatus !== "good" && qualityStatus !== "excellent" && (
							<span className="text-amber-500 font-bold">
								Mic: {qualityStatus.replace("_", " ")}
							</span>
						)}
						{emotionReport && emotionReport.emotion !== "neutral" && (
							<span>
								Acoustics: {emotionReport.emotion} ({Math.round(emotionReport.emotionConfidence * 100)}%)
							</span>
						)}
						<span className="text-neutral-500">{formatTime(recordingTime)}</span>
					</div>
				)}
			</div>

			{/* Recording / Playback Interface */}
			<div className="flex items-center gap-3 h-14 bg-neutral-50 rounded-xl px-4 overflow-hidden border border-neutral-100/60">
				{!isActive ? (
					/* Idle pill */
					<div className="flex-1 text-sm text-neutral-400 select-none">
						Ask the AI assistant anything...
					</div>
				) : (
					/* Active Waveform Pill */
					<div className="flex-1 h-full min-w-0 overflow-hidden flex items-center">
						<span className="h-2 w-2 rounded-full bg-red-500 mr-3 flex-shrink-0 tv-pulse-dot" />
						
						<div className="flex-1 h-full min-w-0 overflow-hidden flex items-center">
							{isAiResponding && gemini.aiAnalyser ? (
								/* Render actual AI playback waveform when responding */
								<AiWaveform analyser={gemini.aiAnalyser} className="w-full h-full" />
							) : (
								/* Render real microphone waveform otherwise */
								<LiveWaveform
									isRecording={isActive && !isAiResponding}
									stream={session?.stream || null}
									height={36}
									showBg={false}
									showBorder={false}
									padding="p-0"
									className="w-full h-full"
								/>
							)}
						</div>
					</div>
				)}

				{/* Session Control Button */}
				<button
					onClick={toggleSession}
					className={cn(
						"h-9 w-9 rounded-full flex items-center justify-center text-white transition-all flex-shrink-0",
						isActive
							? "bg-neutral-950 hover:bg-neutral-800"
							: "bg-orange-500 hover:bg-orange-600 shadow-[0_4px_12px_rgba(249,115,22,0.2)]"
					)}
					title={isActive ? "Stop Voice Assistant" : "Activate Voice Assistant"}
				>
					{isActive ? (
						// Stop icon (square)
						<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
							<rect x="4" y="4" width="16" height="16" rx="2" />
						</svg>
					) : (
						// Mic icon
						<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
							<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z M19 10v2a7 7 0 0 1-14 0v-2 M12 19v4 M8 23h8" />
						</svg>
					)}
				</button>
			</div>

			{/* Probabilistic Disclaimer */}
			{emotionReport && (
				<p className="text-[9px] text-neutral-400 leading-normal italic">
					Note: Acoustic features indicate patterns associated with {emotionReport.emotion}. This is an audio checkup signal and not a medical diagnosis.
				</p>
			)}
		</div>
	);
}

export default VoiceChat;
