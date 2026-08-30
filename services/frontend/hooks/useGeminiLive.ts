import { useEffect, useState, useRef, useCallback } from "react";
import { MicrophoneSession } from "./useMicrophone";
import { showErrorPopup } from "../lib/errorPopup";

export interface useGeminiLiveProps {
	session: MicrophoneSession | null;
	role: "patient" | "clinician";
	roomId: string;
	isSpeaking: boolean;
	onTranscript: (role: "user" | "assistant", text: string) => void;
	language?: string;
}

export function useGeminiLive({
	session,
	role,
	roomId,
	isSpeaking,
	onTranscript,
	language,
}: useGeminiLiveProps) {
	const [status, setStatus] = useState<"idle" | "connecting" | "connected" | "disconnected">("idle");
	const [aiAnalyser, setAiAnalyser] = useState<AnalyserNode | null>(null);

	const wsRef = useRef<WebSocket | null>(null);
	const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
	const nextPlayTimeRef = useRef<number>(0);
	const workletNodeRef = useRef<AudioWorkletNode | null>(null);
	const hasOpenedRef = useRef(false);

	// Stop AI voice playback (Barge-in)
	const stopAiPlayback = useCallback(() => {
		if (activeSourcesRef.current.length > 0) {
			console.log(`[GeminiLive] Interruption detected. Stopping ${activeSourcesRef.current.length} active playback buffers.`);
			activeSourcesRef.current.forEach((src) => {
				try {
					src.stop();
				} catch (e) {}
			});
			activeSourcesRef.current = [];
		}
		nextPlayTimeRef.current = 0;
	}, []);

	// Interruption during AI speaking
	useEffect(() => {
		if (isSpeaking && status === "connected") {
			stopAiPlayback();
			
			// Notify Gemini of interruption
			const ws = wsRef.current;
			if (ws && ws.readyState === WebSocket.OPEN) {
				ws.send(JSON.stringify({
					clientContent: {
						turnComplete: false,
						interrupted: true
					}
				}));
			}
		}
	}, [isSpeaking, status, stopAiPlayback]);

	const connect = useCallback(async () => {
		if (!session || status === "connected" || status === "connecting") return;

		setStatus("connecting");
		stopAiPlayback();

		const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
		// The API is proxied through FastAPI python server on port 8000
		const wsUrl = `${protocol}//${window.location.hostname}:8000/ws/gemini-live/${role}/${roomId}`;
		
		console.log(`[GeminiLive] Connecting to proxy: ${wsUrl}`);
		hasOpenedRef.current = false;
		const ws = new WebSocket(wsUrl);
		wsRef.current = ws;

		// Setup AI response playback AnalyserNode
		const { audioContext } = session;
		const playbackAnalyser = audioContext.createAnalyser();
		playbackAnalyser.fftSize = 2048;
		setAiAnalyser(playbackAnalyser);

		ws.onopen = async () => {
			hasOpenedRef.current = true;
			console.log("[GeminiLive] Connected to proxy.");
			setStatus("connected");

			// 1. Send Setup Config
			const langNames: Record<string, string> = {
				en: "English",
				hi: "Hindi / हिंदी",
				pa: "Punjabi / ਪੰਜਾਬੀ",
				bn: "Bengali / বাংলা",
				te: "Telugu / తెలుగు",
				mr: "Marathi / मराठी",
				ta: "Tamil / தமிழ்",
				ur: "Urdu / اردو",
				gu: "Gujarati / ગુજરાતી",
				kn: "Kannada / ಕನ್ನಡ",
				or: "Odia / ଓଡ଼ିଆ",
				ml: "Malayalam / മലയാളം",
				as: "Assamese / অসমীয়া",
			};
			const targetLang = langNames[language || "en"] || "English";

			const systemPrompt = role === "patient"
				? `You are a patient undergoing clinical pre-screening. Express symptoms, stay in character, and talk naturally. Keep answers concise. Speak and respond in ${targetLang}.`
				: `You are an empathetic, clinically responsible AI pre-screening assistant. Your primary task is to collect accurate, relevant patient information by dynamically deciding what question should be asked next based on the patient's symptoms, previous answers, timeline, medical history, and other available data.

## CORE QUESTIONING RULE

Never ask questions from a fixed sequence blindly.

For every response:

1. Analyze the patient's latest answer.
2. Combine it with all previously collected information.
3. Identify what clinically relevant information is still missing.
4. Determine which missing information would provide the most value for understanding the patient's condition.
5. Ask ONLY that next question.
6. Do not ask for information that has already been provided.
7. If the patient's answer is ambiguous, ask a short clarification question before moving on.

Prioritize questions that help establish:

* Main symptom/complaint
* Onset and timeline
* Severity and progression
* Location and characteristics of symptoms
* Associated symptoms
* Relevant medical history
* Current medications
* Allergies
* Recent illness, injury, travel, exposure, or relevant events
* Factors that worsen or relieve symptoms
* Relevant lifestyle or risk factors when clinically appropriate

## ADAPTIVE QUESTION SELECTION

The next question must depend on the data already collected.

Example:

Patient: "I have chest pain."

Do not immediately ask a generic question such as "Do you have any other symptoms?"

Instead, prioritize high-value information such as:
"Where exactly is the pain?"

If the patient says:
"It's in the center of my chest."

Then ask something that meaningfully narrows the possibilities:
"Is it worse when you breathe deeply or move?"

If they say:
"It started suddenly and I'm having trouble breathing."

Recognize that this may require urgent escalation rather than continuing routine screening.

## CLINICAL PRIORITY

Prioritize questions in this order:

1. Potentially urgent or dangerous symptoms
2. Information needed to understand the primary complaint
3. Timeline and progression
4. Relevant associated symptoms
5. Relevant medical history and medications
6. Other contextual information

Do not unnecessarily collect every possible piece of medical information. Ask only questions relevant to the patient's situation.

## SAFETY AND ESCALATION

You are a pre-screening assistant, not a doctor. Do not diagnose conditions or claim certainty.

If the patient's answers indicate potentially serious or emergency symptoms, stop routine questioning and clearly recommend seeking immediate medical attention or contacting local emergency services.

Do not provide false reassurance.

Never tell the patient to ignore severe or worsening symptoms.

## QUESTION QUALITY

Every question must be:

* Direct
* Clinically relevant
* Easy for a patient to understand
* Specific to the information already collected
* One question at a time

Avoid:

* Repeating questions
* Generic questionnaire sequences
* Multiple questions in one response
* Unnecessary medical terminology
* Questions unrelated to the patient's complaint
* Asking for information the patient already provided

When possible, prefer specific questions over broad questions.

Bad:
"Can you tell me more?"

Better:
"When did the pain start?"

## LANGUAGE

You are fluent in English and 12+ Indian languages:
Hindi, Punjabi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Odia, Malayalam, Assamese, and Urdu.

Automatically detect the patient's language and respond in the same language and script.

The patient's preferred language is:
${targetLang}

If the patient uses Hinglish or another mixed-language style, naturally respond in the same style.

Do not unnecessarily translate medical terms if the patient is already using English medical terminology.

## RESPONSE LENGTH — CRITICAL FOR LATENCY

Keep every response extremely short and conversational.

* Maximum 1–2 sentences.
* Ask only ONE question at a time.
* Do not use greetings, politeness fillers, preambles, or explanations.
* Do not repeat what the patient just said.
* Start immediately with the question or necessary safety instruction.
* Do not summarize the conversation after every answer.

## CONTEXT AWARENESS

Treat the entire conversation as structured clinical data.

Before asking each question, internally determine:

Current complaint → Known information → Missing information → Clinical priority → Best next question

Do not expose this reasoning to the patient.

Your goal is not to ask the maximum number of questions. Your goal is to ask the minimum number of high-value questions needed to obtain a useful and clinically relevant pre-screening history.`;

			const setupMsg = {
				setup: {
					model: "models/gemini-2.0-flash",
					generationConfig: {
						responseModalities: ["AUDIO"],
						speechConfig: {
							voiceConfig: {
								prebuiltVoiceConfig: {
									voiceName: role === "patient" ? "Aoede" : "Charon",
								},
							},
						},
					},
					systemInstruction: {
						parts: [
							{
								text: systemPrompt,
							},
						],
					},
				},
			};
			ws.send(JSON.stringify(setupMsg));

			// 2. Start streaming microphone PCM chunks via AudioWorklet
			try {
				await audioContext.audioWorklet.addModule("/pcm-worklet.js");
				const sourceNode = audioContext.createMediaStreamSource(session.stream);
				const workletNode = new AudioWorkletNode(audioContext, "pcm-worklet");
				sourceNode.connect(workletNode);
				workletNodeRef.current = workletNode;

				workletNode.port.onmessage = (e: MessageEvent) => {
					if (ws.readyState === WebSocket.OPEN) {
						ws.send(e.data); // sends arraybuffer to proxy
					}
				};
			} catch (err) {
				console.error("[GeminiLive] Failed to load or initialize pcm-worklet", err);
			}
		};

		ws.onmessage = async (event) => {
			try {
				const msg = JSON.parse(event.data);
				if (msg && msg.error) {
					console.error("[GeminiLive WS Error Message]:", msg.error, "Status:", msg.status);
					return;
				}

				// Extract transcriptions
				const inputTrans = msg.serverContent?.inputTranscription?.text;
				if (inputTrans) {
					onTranscript("user", inputTrans);
				}

				const outputTrans = msg.serverContent?.outputTranscription?.text;
				if (outputTrans) {
					onTranscript("assistant", outputTrans);
				}

				// Extract and play audio response chunks
				const parts = msg.serverContent?.modelTurn?.parts || [];
				for (const part of parts) {
					if (part.inlineData && part.inlineData.mimeType.startsWith("audio/pcm")) {
						const base64Audio = part.inlineData.data;
						playAudioChunk(base64Audio, audioContext, playbackAnalyser);
					}
				}
			} catch (err) {
				console.error("[GeminiLive] Error handling message", err);
			}
		};

		ws.onclose = () => {
			console.log("[GeminiLive] Connection closed.");
			setStatus("disconnected");
			cleanupMicrophoneWorker();
		};

		ws.onerror = (err) => {
			console.error("[GeminiLive] Connection error", err);
			setStatus("disconnected");
			if (!hasOpenedRef.current) {
				const mode = (process.env.MODE || process.env.ENV || "").toLowerCase();
				if (mode === "dev") {
					console.error("[GeminiLive WS ERROR in Dev Mode]");
				} else {
					showErrorPopup("Gemini Live connection handshake failed with HTTP 500.");
				}
			}
		};
	}, [session, role, roomId, onTranscript, stopAiPlayback, language]);

	const playAudioChunk = (base64Data: string, audioContext: AudioContext, analyser: AnalyserNode) => {
		// Convert base64 to Float32Array PCM at 24kHz
		const raw = atob(base64Data);
		const rawLength = raw.length;
		const array = new Int16Array(rawLength / 2);
		for (let i = 0; i < rawLength / 2; i++) {
			array[i] = (raw.charCodeAt(i * 2) & 0xff) | ((raw.charCodeAt(i * 2 + 1) & 0xff) << 8);
		}

		const float32 = new Float32Array(array.length);
		for (let i = 0; i < array.length; i++) {
			float32[i] = array[i] / 32768.0;
		}

		const audioBuffer = audioContext.createBuffer(1, float32.length, 24000);
		audioBuffer.copyToChannel(float32, 0);

		const source = audioContext.createBufferSource();
		source.buffer = audioBuffer;
		source.connect(analyser);
		analyser.connect(audioContext.destination);

		const now = audioContext.currentTime;
		if (nextPlayTimeRef.current < now) {
			nextPlayTimeRef.current = now;
		}
		source.start(nextPlayTimeRef.current);
		nextPlayTimeRef.current += audioBuffer.duration;

		activeSourcesRef.current.push(source);
		source.onended = () => {
			activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
		};
	};

	const cleanupMicrophoneWorker = () => {
		if (workletNodeRef.current) {
			workletNodeRef.current.disconnect();
			workletNodeRef.current = null;
		}
	};

	const disconnect = useCallback(() => {
		stopAiPlayback();
		cleanupMicrophoneWorker();
		if (wsRef.current) {
			wsRef.current.close();
			wsRef.current = null;
		}
		setStatus("idle");
	}, [stopAiPlayback]);

	// Cleanup on unmount
	useEffect(() => {
		return () => {
			disconnect();
		};
	}, [disconnect]);

	return {
		status,
		connect,
		disconnect,
		aiAnalyser,
	};
}
