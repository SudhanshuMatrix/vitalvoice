import { useCallback, useState, useEffect } from "react";

export interface MicrophoneSession {
	stream: MediaStream;
	audioContext: AudioContext;
	analyser: AnalyserNode;
}

let globalSession: {
	stream: MediaStream;
	audioContext: AudioContext;
	analyser: AnalyserNode;
	sourceNode: MediaStreamAudioSourceNode;
	refCount: number;
} | null = null;

const listeners = new Set<(session: MicrophoneSession | null) => void>();

function notifyListeners() {
	const currentSession: MicrophoneSession | null = globalSession
		? { stream: globalSession.stream, audioContext: globalSession.audioContext, analyser: globalSession.analyser }
		: null;
	listeners.forEach((l) => l(currentSession));
}

export function useMicrophone() {
	const [session, setSession] = useState<MicrophoneSession | null>(
		globalSession
			? { stream: globalSession.stream, audioContext: globalSession.audioContext, analyser: globalSession.analyser }
			: null
	);

	useEffect(() => {
		const listener = (newSession: MicrophoneSession | null) => {
			setSession(newSession);
		};
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}, []);

	const start = useCallback(async (): Promise<MicrophoneSession> => {
		if (globalSession) {
			globalSession.refCount++;
			notifyListeners();
			return {
				stream: globalSession.stream,
				audioContext: globalSession.audioContext,
				analyser: globalSession.analyser,
			};
		}

		console.log("[useMicrophone] Initializing master microphone stream and AudioContext.");
		const stream = await navigator.mediaDevices.getUserMedia({
			audio: {
				channelCount: 1,
				echoCancellation: true,
				noiseSuppression: true,
				autoGainControl: true,
				sampleRate: 16000,
			},
			video: false,
		});

		const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
			sampleRate: 16000,
		});

		const analyser = audioContext.createAnalyser();
		analyser.fftSize = 2048;

		const sourceNode = audioContext.createMediaStreamSource(stream);
		sourceNode.connect(analyser);

		globalSession = {
			stream,
			audioContext,
			analyser,
			sourceNode,
			refCount: 1,
		};

		notifyListeners();
		return { stream, audioContext, analyser };
	}, []);

	const stop = useCallback(() => {
		if (!globalSession) return;

		globalSession.refCount--;
		if (globalSession.refCount <= 0) {
			console.log("[useMicrophone] Reclaimed all session references. Cleaning up stream and context.");
			
			// Stop all tracks
			try {
				globalSession.stream.getTracks().forEach((t) => t.stop());
			} catch (e) {
				console.error("Error stopping tracks", e);
			}

			// Disconnect nodes
			try {
				globalSession.sourceNode.disconnect();
			} catch (e) {}

			// Close audio context
			try {
				globalSession.audioContext.close();
			} catch (e) {
				console.error("Error closing AudioContext", e);
			}

			globalSession = null;
		}

		notifyListeners();
	}, []);

	return {
		session,
		start,
		stop,
		isActive: !!session,
	};
}
