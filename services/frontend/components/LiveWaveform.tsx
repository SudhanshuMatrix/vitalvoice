"use client";

import React, { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import RecordPlugin from "wavesurfer.js/dist/plugins/record.js";
import { cn } from "@/lib/utils";

interface LiveWaveformProps {
	isRecording: boolean;
	height?: number;
	onError?: (error: Error) => void;
	className?: string;
	showBg?: boolean;
	showBorder?: boolean;
	padding?: string;
	stream?: MediaStream | null;
}

export function LiveWaveform({
	isRecording,
	height = 160,
	onError,
	className,
	showBg = true,
	showBorder = true,
	padding = "p-4",
	stream,
}: LiveWaveformProps) {
	const containerRef = useRef<HTMLDivElement | null>(null);
	const wavesurferRef = useRef<WaveSurfer | null>(null);
	const recordRef = useRef<any | null>(null);
	const [isInitialized, setIsInitialized] = useState(false);
	const [permissionDenied, setPermissionDenied] = useState(false);
	
	// Keep track of the currently active cloned stream to stop it on cleanup
	const clonedStreamRef = useRef<MediaStream | null>(null);

	// 1. Initialize WaveSurfer and RecordPlugin on mount
	useEffect(() => {
		if (typeof window === "undefined" || !containerRef.current) return;

		let wavesurferInstance: WaveSurfer | null = null;
		let recordPluginInstance: any = null;

		try {
			wavesurferInstance = WaveSurfer.create({
				container: containerRef.current,
				height: height,
				waveColor: "#E19058",
				progressColor: "#E19058",
				cursorColor: "transparent",
				barWidth: 3,
				barGap: 3,
				barRadius: 2,
				interact: false,
			});

			recordPluginInstance = wavesurferInstance.registerPlugin(
				RecordPlugin.create({
					renderRecordedAudio: false,
					scrollingWaveform: false,
					continuousWaveform: true,
					continuousWaveformDuration: 10,
				})
			);

			wavesurferRef.current = wavesurferInstance;
			recordRef.current = recordPluginInstance;
			setIsInitialized(true);
		} catch (err) {
			console.error("Failed to initialize WaveSurfer or RecordPlugin:", err);
			if (onError && err instanceof Error) {
				onError(err);
			}
		}

		// Cleanup on unmount
		return () => {
			if (recordPluginInstance) {
				try {
					if (recordPluginInstance.isRecording()) {
						recordPluginInstance.stopRecording();
					}
					recordPluginInstance.stopMic();
				} catch (e) {
					console.warn("Error during RecordPlugin cleanup:", e);
				}
				try {
					recordPluginInstance.destroy();
				} catch (e) {
					console.warn("Error destroying RecordPlugin:", e);
				}
			}

			if (wavesurferInstance) {
				try {
					wavesurferInstance.destroy();
				} catch (e) {
					console.warn("Error destroying WaveSurfer:", e);
				}
			}

			// Clean up any cloned streams
			if (clonedStreamRef.current) {
				clonedStreamRef.current.getTracks().forEach((track) => track.stop());
				clonedStreamRef.current = null;
			}

			wavesurferRef.current = null;
			recordRef.current = null;
			setIsInitialized(false);
		};
	}, [height, onError]);

	// 2. Control recording state based on isRecording and stream prop
	useEffect(() => {
		const record = recordRef.current;
		if (!record || !isInitialized) return;

		const startRecordingSession = async () => {
			try {
				setPermissionDenied(false);
				
				// If a parent stream is provided, clone it and render
				if (stream) {
					// Stop any existing cloned stream tracks first
					if (clonedStreamRef.current) {
						clonedStreamRef.current.getTracks().forEach((track) => track.stop());
					}
					
					const cloned = stream.clone();
					clonedStreamRef.current = cloned;
					record.renderMicStream(cloned);
				} else {
					// Fallback to internal microphone access
					if (!record.isRecording()) {
						await record.startRecording();
					}
				}
			} catch (err: any) {
				console.error("Failed to start microphone recording:", err);
				setPermissionDenied(true);
				if (onError) {
					onError(err instanceof Error ? err : new Error(String(err)));
				}
			}
		};

		const stopRecordingSession = () => {
			try {
				if (record.isRecording()) {
					record.stopRecording();
				}
				record.stopMic();
				
				// Stop cloned tracks to release resource
				if (clonedStreamRef.current) {
					clonedStreamRef.current.getTracks().forEach((track) => track.stop());
					clonedStreamRef.current = null;
				}
			} catch (err) {
				console.error("Failed to stop recording or stop mic:", err);
			}
		};

		if (isRecording) {
			startRecordingSession();
		} else {
			stopRecordingSession();
		}
	}, [isRecording, isInitialized, stream, onError]);

	return (
		<div
			className={cn(
				"w-full relative flex items-center justify-center transition-all duration-200",
				showBg ? "bg-white" : "bg-transparent",
				showBorder ? "border border-neutral-100" : "border-none",
				showBg || showBorder ? "rounded-lg" : "",
				padding,
				className
			)}
			style={{ 
				height: `${height}px`,
				minHeight: showBg || showBorder ? `${height + 32}px` : `${height}px`
			}}
		>
			<div ref={containerRef} className="w-full h-full flex items-center" />
			{permissionDenied && (
				<div className="absolute inset-0 flex items-center justify-center bg-white/95 rounded-lg">
					<p className="text-sm text-red-500 font-medium">
						Microphone permission denied.
					</p>
				</div>
			)}
		</div>
	);
}

export default LiveWaveform;
