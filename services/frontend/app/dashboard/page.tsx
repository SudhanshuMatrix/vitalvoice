"use client";

import React, { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DotPattern } from "@/components/ui/dot-pattern";
import { cn } from "@/lib/utils";
import { BACKEND_HTTP, BACKEND_WS, Role } from "@/lib/types";
import ClinicianVideoPanel from "@/components/ClinicianVideoPanel";
import { useVideoCall } from "@/lib/useVideoCall";

// Environment variable for Assistant name
const ASSISTANT_NAME = process.env.NEXT_PUBLIC_AI_ASSISTANT_NAME || "VITALVOICE Assistant";

interface Patient {
	id: string;
	patient_name: string;
	condition_category: string;
	last_update: string;
	access_status: "pending" | "accepted" | "declined" | "none";
	request_id: string | null;
}

const LANGUAGE_MAP: Record<string, { bcp47: string; name: string }> = {
	en: { bcp47: "en-US", name: "English" },
	hi: { bcp47: "hi-IN", name: "Hindi" },
	pa: { bcp47: "pa-IN", name: "Punjabi" },
	bn: { bcp47: "bn-IN", name: "Bengali" },
	te: { bcp47: "te-IN", name: "Telugu" },
	mr: { bcp47: "mr-IN", name: "Marathi" },
	ta: { bcp47: "ta-IN", name: "Tamil" },
	ur: { bcp47: "ur-PK", name: "Urdu" },
	gu: { bcp47: "gu-IN", name: "Gujarati" },
	kn: { bcp47: "kn-IN", name: "Kannada" },
	or: { bcp47: "or-IN", name: "Odia" },
	ml: { bcp47: "ml-IN", name: "Malayalam" },
	as: { bcp47: "as-IN", name: "Assamese" },
};

const ASSISTANT_GREETINGS: Record<string, string> = {
	en: "Hello, I am the VITALVOICE AI Assistant. How can I assist you with this patient's pre-screening record today?",
	hi: "नमस्ते, मैं ट्रूवॉइस एआई सहायक हूँ। आज मैं इस रोगी के प्री-स्क्रीनिंग रिकॉर्ड में आपकी कैसे मदद कर सकता हूँ?",
	pa: "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ, ਮੈਂ ਟਰੂਵੌਇਸ ਏਆਈ ਸਹਾਇਕ ਹਾਂ। ਅੱਜ ਮੈਂ ਇਸ ਮਰੀਜ਼ ਦੇ ਪ੍ਰੀ-ਸਕ੍ਰੀਨਿੰਗ ਰਿਕਾਰਡ ਵਿੱਚ ਤੁਹਾਡੀ ਕਿਵੇਂ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ?",
	bn: "হ্যালো, আমি ট্রুভয়েস এআই অ্যাসিস্ট্যান্ট। আজ আমি এই রোগীর প্রাক-স্ক্রীনিং রেকর্ডে আপনাকে কীভাবে সাহায্য করতে পারি?",
	te: "హలో, నేను ట్రూవాయిస్ AI అసిస్టెంట్‌ని. ఈ రోజు ఈ రోగి యొక్క ప్రీ-స్క్రీనింగ్ రికార్డ్‌తో నేను మీకు ఎలా సహాయం చేయగలను?",
	mr: "नमस्कार, मी ट्रूव्हाॅईस एआय सहाय्यक आहे. आज मी या रुग्णाच्या प्री-स्क्रीनिंग रेकॉर्डमध्ये तुम्हाला कशी मदत करू शकतो?",
	ta: "வணக்கம், நான் ட்ரூவாய்ஸ் ஏஐ உதவியாளர். இந்த நோயாளிக்கான முன் பரிசோதனை பதிவில் இன்று நான் உங்களுக்கு எவ்வாறு உதவ முடியும்?",
	ur: "ہیلو، میں ٹرو وائس اے آئی اسسٹنٹ ہوں۔ آج میں اس مریض کے پری اسکریننگ ریکارڈ میں آپ کی کیسے مدد کر سکتا ہوں؟",
	gu: "નમસ્તે, હું ટ્રુવોઈસ એઆઈ આસિસ્ટન્ટ છું. આજે હું આ દર્દીના પ્રી-સ્ક્રીનિંગ રેકોર્ડમાં તમને કેવી રીતે મદદ કરી શકું?",
	kn: "ಹಲೋ, ನಾನು ಟ್ರೂವಾಯ್ಸ್ ಎಐ ಅಸಿಸ್ಟೆಂಟ್. ಈ ರೋಗಿಯ ಪ್ರಿ-ಸ್ಕ್ರೀನಿಂಗ್ ರೆಕಾರ್ಡ್‌ನಲ್ಲಿ ಇಂದು ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಹುದು?",
	or: "ନମସ୍କାର, ମୁଁ ଟ୍ରୁଭଏସ୍ ଏଆଇ ଆସିଷ୍ଟାଣ୍ଟ | ଆଜి ଏହି ରୋଗୀର ପ୍ରି-ସ୍କ୍ରିନିଂ ରେକର୍ଡରେ ମୁଁ ଆପଣଙ୍କୁ କିପରି ସାହାଯ្យ କରିପାରିବି?",
	ml: "ഹലോ, ഞാൻ ട്രൂവോയ്സ് എഐ അസിസ്റ്റന്റ് ആണ്. ഈ രോഗിയുടെ പ്രീ-സ്ക്രീനിംഗ് റെക്കോർഡിൽ ഇന്ന് എനിക്ക് നിങ്ങളെ എങ്ങനെ സഹായിക്കാനാകും?",
	as: "নমস্কাৰ, মই ট্ৰুভইচ এআই এচিষ্টেণ্ট। আজি মই এই ৰোগীজনৰ প্ৰি-স্ক্ৰীনিং ৰেকৰ্ডত আপোনাক কেনেকৈ সহায় কৰিব পাৰোঁ?",
};

function renderMarkdown(text: string) {
	if (!text) return null;
	const lines = text.split("\n");
	return lines.map((line, idx) => {
		let isListItem = false;
		let cleanLine = line.trim();
		if (cleanLine.startsWith("* ")) {
			isListItem = true;
			cleanLine = cleanLine.substring(2);
		} else if (cleanLine.startsWith("- ")) {
			isListItem = true;
			cleanLine = cleanLine.substring(2);
		}

		let isHeader = false;
		let headerLevel = 0;
		if (cleanLine.startsWith("#")) {
			const matchHeader = cleanLine.match(/^(#{1,6})\s+(.*)$/);
			if (matchHeader) {
				isHeader = true;
				headerLevel = matchHeader[1].length;
				cleanLine = matchHeader[2];
			}
		}

		const parts: React.ReactNode[] = [];
		const regex = /\*\*(.*?)\*\*/g;
		let lastIndex = 0;
		let match;
		while ((match = regex.exec(cleanLine)) !== null) {
			if (match.index > lastIndex) {
				parts.push(cleanLine.substring(lastIndex, match.index));
			}
			parts.push(
				<strong key={match.index} className="font-bold text-neutral-900">
					{match[1]}
				</strong>
			);
			lastIndex = regex.lastIndex;
		}
		if (lastIndex < cleanLine.length) {
			parts.push(cleanLine.substring(lastIndex));
		}

		if (isHeader) {
			const headerClasses = [
				"text-base font-bold text-neutral-900 mt-3 mb-1 font-['Space_Grotesk']", // h1
				"text-sm font-bold text-neutral-900 mt-2.5 mb-1 font-['Space_Grotesk']", // h2
				"text-xs font-bold text-neutral-900 mt-2 mb-1 font-['Space_Grotesk']", // h3
				"text-xs font-bold text-neutral-900 mt-1.5 mb-1 font-['Space_Grotesk']", // h4
				"text-[10px] font-bold text-neutral-900 mt-1 mb-1 font-['Space_Grotesk']", // h5
				"text-[9px] font-bold text-neutral-900 mt-1 mb-1 font-['Space_Grotesk']", // h6
			];
			const hClass = headerClasses[headerLevel - 1] || headerClasses[2];
			return (
				<div key={idx} className={hClass}>
					{parts}
				</div>
			);
		}

		if (isListItem) {
			return (
				<div key={idx} className="flex items-start gap-1.5 pl-4 py-0.5">
					<span className="text-neutral-400 select-none">•</span>
					<span className="flex-1">{parts}</span>
				</div>
			);
		}

		if (cleanLine === "") {
			return <div key={idx} className="h-2" />;
		}

		return (
			<div key={idx} className="py-0.5">
				{parts}
			</div>
		);
	});
}

export default function DoctorDashboard() {
	const router = useRouter();
	const [token, setToken] = useState<string | null>(null);
	const [doctorProfile, setDoctorProfile] = useState<any>(null);
	const [loadingDoctor, setLoadingDoctor] = useState(true);
	const [patients, setPatients] = useState<Patient[]>([]);
	const [loadingPatients, setLoadingPatients] = useState(true);
	const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
	const [selectedHistory, setSelectedHistory] = useState<any>(null);
	const [linkToken, setLinkToken] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [origin, setOrigin] = useState("");
	const [assistantLanguage, setAssistantLanguage] = useState("en");
	// Toast notifications
	const [toastError, setToastError] = useState<{ title: string; detail?: string; type?: "success" | "error" } | null>(null);
	const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

	const showToast = (title: string, detail?: string, type: "success" | "error" = "error") => {
		setToastError({ title, detail, type });
		if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
		toastTimerRef.current = setTimeout(() => setToastError(null), 6000);
	};

	// Ambulance Emergency Alerts & Browser Notification state
	const [ambulanceAlerts, setAmbulanceAlerts] = useState<any[]>([]);
	const [activeEmergencyAlert, setActiveEmergencyAlert] = useState<any | null>(null);
	const [notifPermission, setNotifPermission] = useState<string>("default");

	// Audio Alert Generator
	const playEmergencyAudioAlert = () => {
		if (typeof window === "undefined") return;
		try {
			const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
			if (!AudioCtx) return;
			const ctx = new AudioCtx();
			const playTone = (freq: number, start: number, duration: number) => {
				const osc = ctx.createOscillator();
				const gain = ctx.createGain();
				osc.type = "sine";
				osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
				gain.gain.setValueAtTime(0.3, ctx.currentTime + start);
				gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + start + duration);
				osc.connect(gain);
				gain.connect(ctx.destination);
				osc.start(ctx.currentTime + start);
				osc.stop(ctx.currentTime + start + duration);
			};
			playTone(880, 0, 0.15);
			playTone(1100, 0.2, 0.25);
			playTone(880, 0.5, 0.15);
			playTone(1100, 0.7, 0.35);
		} catch (e) {
			console.error("Audio alert error:", e);
		}
	};

	// Request Browser / PWA Notification permission
	const requestNotificationPermission = async () => {
		if (typeof window !== "undefined" && "Notification" in window) {
			try {
				const perm = await Notification.requestPermission();
				setNotifPermission(perm);
				if (perm === "granted") {
					showToast("Notifications Enabled", "You will receive instant system popups for ambulance calls and emergency alerts.", "success");
				}
			} catch (e) {
				console.error(e);
			}
		}
	};

	// Trigger Web / PWA Notification Popup
	const triggerWebNotification = (title: string, body: string, url = "/dashboard") => {
		if (typeof window === "undefined" || !("Notification" in window)) return;
		if (Notification.permission === "granted") {
			try {
				if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
					navigator.serviceWorker.ready.then((reg) => {
						reg.showNotification(title, {
							body,
							icon: "/icons/icon-192.png",
							badge: "/icons/icon-192.png",
							tag: "ambulance-alert",
							renotify: true,
							vibrate: [200, 100, 200, 100, 400],
							data: { url }
						} as any);
					});
				} else {
					new Notification(title, {
						body,
						icon: "/icons/icon-192.png",
						tag: "ambulance-alert"
					});
				}
			} catch (err) {
				console.error("Notification creation failed:", err);
			}
		}
	};

	// Fetch recent ambulance alerts
	const fetchAmbulanceAlerts = async (jwtToken: string) => {
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/doctors/ambulance-alerts?t=${Date.now()}`, {
				headers: { Authorization: `Bearer ${jwtToken}` },
			});
			if (res.ok) {
				const data = await res.json();
				setAmbulanceAlerts(data || []);
			}
		} catch (err) {
			console.error("Error fetching ambulance alerts:", err);
		}
	};

	// Connect to Global Dashboard WebSocket for real-time Emergency Alerts
	useEffect(() => {
		if (!token) return;

		if (typeof window !== "undefined" && "Notification" in window) {
			setNotifPermission(Notification.permission);
		}

		fetchAmbulanceAlerts(token);

		let ws: WebSocket | null = null;
		try {
			const wsUrl = `${BACKEND_WS}/ws/dashboard/all`;
			ws = new WebSocket(wsUrl);

			ws.onmessage = (evt) => {
				try {
					const data = JSON.parse(evt.data);
					if (data && data.type === "ambulance_alert") {
						playEmergencyAudioAlert();
						setActiveEmergencyAlert(data);
						setAmbulanceAlerts((prev) => [data, ...prev]);
						triggerWebNotification(
							`🚨 AMBULANCE CALL: ${data.patient_name || "Patient"}`,
							`Location/Notes: ${data.location || "Patient Dashboard Emergency Request"}`
						);
						fetchPatients(token, true);
					}
				} catch (e) {
					console.error("Error parsing WS message:", e);
				}
			};
		} catch (err) {
			console.error("WS connection error:", err);
		}

		const interval = setInterval(() => {
			fetchAmbulanceAlerts(token);
		}, 10000);

		return () => {
			if (ws) ws.close();
			clearInterval(interval);
		};
	}, [token]);

	const getTriageInfo = (p: any) => {
		const hasAmbulance = ambulanceAlerts.some((a) => a.history_id === p.id);
		let level = p.triage_level || p.triageLevel;
		let maxSeverity = 0;
		if (selectedHistory && selectedHistory.id === p.id && selectedHistory.timeline) {
			selectedHistory.timeline.forEach((evt: any) => {
				if (evt.severity && evt.severity > maxSeverity) {
					maxSeverity = evt.severity;
				}
			});
		}

		if (hasAmbulance) level = "RED";

		if (!level) {
			if (maxSeverity >= 5) level = "RED";
			else if (maxSeverity === 3 || maxSeverity === 4) level = "YELLOW";
			else level = "GREEN";
		}
		level = level.toUpperCase();

		if (level === "RED" || hasAmbulance) {
			return {
				code: "RED",
				label: "RED (Most Critical)",
				treatment: "Immediate Care Required",
				badgeBg: "bg-red-600 text-white border-red-700",
				dotBg: "bg-red-500",
			};
		} else if (level === "YELLOW") {
			return {
				code: "YELLOW",
				label: "YELLOW (Less Critical)",
				treatment: "In-Hospital Treatment Required",
				badgeBg: "bg-amber-500 text-white border-amber-600",
				dotBg: "bg-amber-500",
			};
		} else if (level === "BLACK") {
			return {
				code: "BLACK",
				label: "BLACK (Moribund)",
				treatment: "Deceased / Expectant",
				badgeBg: "bg-neutral-900 text-white border-neutral-950",
				dotBg: "bg-neutral-900",
			};
		} else {
			return {
				code: "GREEN",
				label: "GREEN (Ambulatory)",
				treatment: "No Life/Limb Threatening Injury",
				badgeBg: "bg-emerald-600 text-white border-emerald-700",
				dotBg: "bg-emerald-500",
			};
		}
	};

	const handleUpdateTriage = async (historyId: string, triageLevel: string) => {
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/histories/${historyId}`, {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({ triage_level: triageLevel }),
			});
			if (res.ok) {
				setPatients((prev) =>
					prev.map((p) => (p.id === historyId ? { ...p, triage_level: triageLevel } : p))
				);
				if (selectedHistory && selectedHistory.id === historyId) {
					setSelectedHistory((prev: any) => ({ ...prev, triage_level: triageLevel }));
				}
				showToast("Triage Updated", `Patient triage set to ${triageLevel}`, "success" as any);
			} else {
				showToast("Update Failed", "Could not update triage status.");
			}
		} catch (err) {
			console.error("Error updating triage level:", err);
			showToast("Network Error", "Failed to reach server.");
		}
	};

	// Tabs/panels
	const [activeTab, setActiveTab] = useState<"timeline" | "summary" | "prescribe" | "assistant" | "video">("summary");

	// Track viewed patient summaries
	const [viewedPatientIds, setViewedPatientIds] = useState<string[]>(() => {
		if (typeof window !== "undefined") {
			const stored = localStorage.getItem("tv_viewed_summaries");
			return stored ? JSON.parse(stored) : [];
		}
		return [];
	});

	const getAIQuestionForEvent = (item: any, index: number) => {
		if (!selectedHistory || !selectedHistory.messages) return null;
		const messages = selectedHistory.messages;
		
		// Find all user messages in the chat history
		const userMessages = messages.filter((m: any) => m.role === "user");
		
		if (index < userMessages.length) {
			const targetUserMsg = userMessages[index];
			const originalIndex = messages.indexOf(targetUserMsg);
			if (originalIndex > 0) {
				const prevMsg = messages[originalIndex - 1];
				if (prevMsg && prevMsg.role === "assistant") {
					return prevMsg.content;
				}
			}
		}

		// Fallback: match by content
		const contentIndex = messages.findIndex((m: any) => m.role === "user" && m.content === item.transcript);
		if (contentIndex > 0) {
			const prevMsg = messages[contentIndex - 1];
			if (prevMsg && prevMsg.role === "assistant") {
				return prevMsg.content;
			}
		}

		return null;
	};

	const markSummaryAsViewed = (patientId: string) => {
		const updated = [...viewedPatientIds];
		if (!updated.includes(patientId)) {
			updated.push(patientId);
			setViewedPatientIds(updated);
			localStorage.setItem("tv_viewed_summaries", JSON.stringify(updated));
		}

		// Find the next patient with a summary
		const patientsWithSummaries = patients.filter((p: any) => p.has_summary || (selectedHistory && selectedHistory.id === p.id && selectedHistory.report));
		const currentIdx = patientsWithSummaries.findIndex((p: any) => p.id === patientId);

		if (patientsWithSummaries.length > 1) {
			// Find the next unviewed one starting from the current index onwards (circular search)
			let nextPatient = null;
			for (let i = 1; i <= patientsWithSummaries.length; i++) {
				const idx = (currentIdx + i) % patientsWithSummaries.length;
				const cand = patientsWithSummaries[idx];
				if (cand.id !== patientId && !updated.includes(cand.id)) {
					nextPatient = cand;
					break;
				}
			}

			// If no unviewed summary exists, just pick the next index regardless
			if (!nextPatient) {
				const nextIdx = (currentIdx + 1) % patientsWithSummaries.length;
				nextPatient = patientsWithSummaries[nextIdx];
			}

			if (nextPatient && nextPatient.id !== patientId) {
				setSelectedPatientId(nextPatient.id);
			}
		}
	};

	// Prescription fields
	const [medSearchQuery, setMedSearchQuery] = useState("");
	const [medSearchResults, setMedSearchResults] = useState<any[]>([]);
	const [selectedMed, setSelectedMed] = useState<any>(null);
	const [dose, setDose] = useState("");
	const [frequency, setFrequency] = useState("Once daily");
	const [duration, setDuration] = useState("5 days");
	const [instruction, setInstruction] = useState("After food");
	const [notes, setNotes] = useState("");
	const [prescSuccess, setPrescSuccess] = useState(false);
	const [mounted, setMounted] = useState(false);

	// Doctor editing states
	const [isEditingPatient, setIsEditingPatient] = useState(false);
	const [editPatientName, setEditPatientName] = useState("");
	const [editPatientAadhaar, setEditPatientAadhaar] = useState("");
	const [copiedLink, setCopiedLink] = useState(false);
	const [copiedModalLink, setCopiedModalLink] = useState(false);
	const [isSearchingMeds, setIsSearchingMeds] = useState(false);

	// Medicine editing states
	const [editingPrescription, setEditingPrescription] = useState<any>(null);
	const [editDose, setEditDose] = useState("");
	const [editFrequency, setEditFrequency] = useState("Once daily");
	const [editDuration, setEditDuration] = useState("5 days");
	const [editInstruction, setEditInstruction] = useState("After food");
	const [editNotes, setEditNotes] = useState("");

		// Assistant query fields
	const [assistantQuery, setAssistantQuery] = useState("");
	const [assistantChat, setAssistantChat] = useState<Array<{ role: "user" | "assistant"; content: string; attachmentId?: string | null; attachmentName?: string | null }>>([]);
	const [isRecording, setIsRecording] = useState(false);
	const [assistantStatus, setAssistantStatus] = useState<"idle" | "listening" | "transcribing" | "querying">("idle");
	const mediaRecorderRef = useRef<MediaRecorder | null>(null);
	const audioChunksRef = useRef<Blob[]>([]);
	const audioContextRef = useRef<AudioContext | null>(null);
	const analyserRef = useRef<AnalyserNode | null>(null);
	const rafRef = useRef<number | null>(null);
	const [pitchBars, setPitchBars] = useState<number[]>(Array(96).fill(10));

	// Attachment previewer
	const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(null);
	const previewAttachment = selectedHistory?.attachments?.find((a: any) => a.id === previewAttachmentId);
	const isPdf = previewAttachment?.mime_type === "application/pdf" || 
	              previewAttachment?.original_name?.toLowerCase().endsWith(".pdf");

	// WebRTC consultation streams
	const [videoCallActive, setVideoCallActive] = useState(false);
	const [videoCallStarting, setVideoCallStarting] = useState(false);
	const [localStream, setLocalStream] = useState<MediaStream | null>(null);
	const [micOn, setMicOn] = useState(true);
	const [camOn, setCamOn] = useState(true);
	const [videoCallRoomId, setVideoCallRoomId] = useState<string | null>(null);
	const [shareLink, setShareLink] = useState<string | null>(null);

	const videoState = useVideoCall({
		roomId: videoCallRoomId,
		role: "clinician" as Role,
		localStream,
		enabled: videoCallActive,
	});

	useEffect(() => {
		setMounted(true);
		const savedToken = localStorage.getItem("doctor_token");
		if (!savedToken) {
			router.push("/login");
			return;
		}
		setToken(savedToken);
		fetchDoctorData(savedToken);
		fetchPatients(savedToken, false);
		setOrigin(window.location.origin);
	}, []);



	// Reset assistant greeting with chosen language
	useEffect(() => {
		if (selectedPatientId) {
			setAssistantChat([
				{
					role: "assistant",
					content: ASSISTANT_GREETINGS[assistantLanguage] || ASSISTANT_GREETINGS["en"],
				},
			]);
		}
	}, [assistantLanguage, selectedPatientId]);

	// Select patient history detail loader
	useEffect(() => {
		if (!selectedPatientId || !token) {
			setSelectedHistory(null);
			return;
		}

		// Initial fetch - only call if we are NOT editing
		if (!isEditingPatient) {
			setSelectedHistory(null);
			fetchHistoryDetail(selectedPatientId, token, false);
		}
	}, [selectedPatientId, token, isEditingPatient]);

	const fetchDoctorData = async (jwtToken: string) => {
		setLoadingDoctor(true);
		try {
			const res = await fetch(`${BACKEND_HTTP}/doctors/profile?t=${Date.now()}`, {
				headers: { Authorization: `Bearer ${jwtToken}` },
				cache: "no-store",
			});
			if (res.ok) {
				const data = await res.json();
				setDoctorProfile(data);
			}
		} catch (err) {
			console.error("Error fetching doctor profile", err);
		} finally {
			setLoadingDoctor(false);
		}
	};

	const fetchPatients = async (jwtToken: string, silent = false) => {
		if (!silent) setLoadingPatients(true);
		try {
			const res = await fetch(`${BACKEND_HTTP}/doctors/patients?t=${Date.now()}`, {
				headers: { Authorization: `Bearer ${jwtToken}` },
				cache: "no-store",
			});
			if (res.ok) {
				const data = await res.json();
				setPatients(data || []);
			}
		} catch (err) {
			console.error("Error fetching patient histories", err);
		} finally {
			if (!silent) setLoadingPatients(false);
		}
	};

	const fetchHistoryDetail = async (id: string, jwtToken: string, silent = false) => {
		// Only cancel speech on explicit (non-silent) fetches — don't interrupt ongoing readback
		if (!silent && typeof window !== "undefined" && window.speechSynthesis) {
			window.speechSynthesis.cancel();
		}
		if (!silent) setLoading(true);
		setError(null);
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/histories/${id}?t=${Date.now()}`, {
				headers: { Authorization: `Bearer ${jwtToken}` },
				cache: "no-store",
			});
			if (res.ok) {
				const data = await res.json();
				console.log("fetchHistoryDetail success:", data);
				setSelectedHistory(data);

				if (!silent) {
					console.log("[DEBUG] fetchHistoryDetail explicit load -> resetting isEditingPatient");
					setEditPatientName(data.patient_name || "");
					setEditPatientAadhaar("");
					setIsEditingPatient(false);
				}
				// NOTE: do NOT reset assistantChat here — the useEffect([assistantLanguage, selectedPatientId])
				// already handles the greeting. Resetting it here caused a stale-closure bug where the
				// 5-second polling interval always reverted the chat to English (the language value
				// captured when the interval was first created).
			} else {
				throw new Error("Failed to load history details");
			}
		} catch (err: any) {
			setError(err.message);
		} finally {
			if (!silent) setLoading(false);
		}
	};

	const handleGenerateAISummary = async () => {
		if (!token || !selectedPatientId || !selectedHistory) return;

		setLoading(true);
		try {
			const events: any[] = [];
			
			// Map timeline events
			if (selectedHistory.timeline) {
				selectedHistory.timeline.forEach((evt: any) => {
					events.push({
						type: "timeline_event",
						transcript: evt.transcript,
						symptom: evt.symptom || undefined,
						severity: evt.severity || undefined,
						temperature: evt.temperature || undefined,
					});
				});
			}

			// Map message chat history (if any)
			if (selectedHistory.messages) {
				selectedHistory.messages.forEach((msg: any) => {
					events.push({
						type: "message",
						role: msg.role,
						content: msg.content,
					});
				});
			}

			const res = await fetch(`/api/summary/${selectedPatientId}`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ events }),
			});

			if (res.ok) {
				const data = await res.json();
				if (data.summary) {
					// Update local history detail state
					setSelectedHistory((prev: any) => ({
						...prev,
						report: data.summary,
					}));
					// Refresh patients list so it updates on left sidebar
					fetchPatients(token);
				}
			} else {
				throw new Error("Failed to generate summary report");
			}
		} catch (err: any) {
			setError(err.message || "Summarization failed");
		} finally {
			setLoading(false);
		}
	};

	const handleUpdatePatientProfile = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!token || !selectedPatientId || !editPatientName.trim()) return;

		try {
			const res = await fetch(`/api/histories/${selectedPatientId}`, {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({
					patient_name: editPatientName,
					aadhaar_id: editPatientAadhaar,
				}),
			});

			if (res.ok) {
				console.log("Patient profile updated successfully, refreshing details...");
				setIsEditingPatient(false);
				fetchHistoryDetail(selectedPatientId, token, true);
				fetchPatients(token);
			}
		} catch (err) {
			console.error(err);
		}
	};

	const handleDeletePatient = async () => {
		if (!token || !selectedPatientId || !selectedHistory) return;

		const confirmed = window.confirm(`Are you sure you want to permanently delete the patient record for "${selectedHistory.patient_name || "this patient"}"? This will delete all their diagnostic timeline, voice observations, prescriptions, and reports.`);
		if (!confirmed) return;

		try {
			const res = await fetch(`/api/histories/${selectedPatientId}`, {
				method: "DELETE",
				headers: {
					Authorization: `Bearer ${token}`,
				},
			});
			if (res.ok) {
				console.log("Patient deleted successfully");
				setSelectedPatientId(null);
				setSelectedHistory(null);
				fetchPatients(token);
			} else {
				alert("Failed to delete patient record. Access forbidden or server error.");
			}
		} catch (err) {
			console.error("Error deleting patient", err);
			alert("Error connecting to server to delete patient.");
		}
	};

	const copyToClipboard = (text: string) => {
		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(text)
				.then(() => {
					console.log("Copied to clipboard via browser API");
				})
				.catch((err) => {
					console.error("Clipboard API failed, trying fallback:", err);
					fallbackCopyText(text);
				});
		} else {
			fallbackCopyText(text);
		}
	};

	const fallbackCopyText = (text: string) => {
		try {
			const textArea = document.createElement("textarea");
			textArea.value = text;
			textArea.style.top = "0";
			textArea.style.left = "0";
			textArea.style.position = "fixed";
			document.body.appendChild(textArea);
			textArea.focus();
			textArea.select();
			const successful = document.execCommand("copy");
			document.body.removeChild(textArea);
			if (successful) {
				console.log("Copied to clipboard via fallback execCommand");
			} else {
				console.error("Fallback copy command unsuccessful");
			}
		} catch (err) {
			console.error("Fallback copy execution error", err);
		}
	};

	const handleCopyPatientLink = () => {
		if (!selectedHistory) return;
		const url = `${window.location.origin}/pre-screening/${selectedHistory.patient_token}`;
		copyToClipboard(url);
		setCopiedLink(true);
		setTimeout(() => setCopiedLink(false), 2000);
		showToast("Link copied", "Patient pre-screening link copied to clipboard", "success");
	};

	const handleLogout = () => {
		if (typeof window !== "undefined" && window.speechSynthesis) {
			window.speechSynthesis.cancel();
		}
		localStorage.removeItem("doctor_token");
		localStorage.removeItem("doctor_id");
		router.push("/login");
	};

	const handleGenerateLink = async () => {
		if (!token) return;
		try {
			const res = await fetch(`${BACKEND_HTTP}/doctors/links`, {
				method: "POST",
				headers: { Authorization: `Bearer ${token}` },
			});
			if (res.ok) {
				const data = await res.json();
				setLinkToken(data.token);
			}
		} catch (err) {
			console.error(err);
		}
	};

	const handleRequestAccess = async (patientId: string) => {
		if (!token) return;
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/access-requests`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({ history_id: patientId }),
			});
			if (res.ok) {
				fetchPatients(token);
				if (selectedPatientId === patientId) {
					fetchHistoryDetail(patientId, token);
				}
			}
		} catch (err) {
			console.error(err);
		}
	};

	// Medicine Auto-complete Search
	useEffect(() => {
		// Prevent re-triggering search when selecting a medicine from the dropdown
		if (selectedMed && selectedMed.name === medSearchQuery) {
			setMedSearchResults([]);
			setIsSearchingMeds(false);
			return;
		}

		if (medSearchQuery.trim().length > 1) {
			setIsSearchingMeds(true);
			fetch(`${BACKEND_HTTP}/api/medicines/search?q=${medSearchQuery}`)
				.then((res) => res.json())
				.then((data) => {
					setMedSearchResults(data || []);
					setIsSearchingMeds(false);
				})
				.catch((err) => {
					console.error(err);
					setIsSearchingMeds(false);
				});
		} else {
			setMedSearchResults([]);
			setIsSearchingMeds(false);
		}
	}, [medSearchQuery, selectedMed]);

	const handleAddPrescription = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!token || !selectedPatientId || !selectedMed) return;

		const payload = {
			health_history_id: selectedPatientId,
			items: [
				{
					medicine_name: selectedMed.name,
					generic_name: selectedMed.generic_name,
					strength: selectedMed.strength,
					form: selectedMed.form,
					dose: dose,
					frequency: frequency,
					duration: duration,
					timing_instruction: instruction,
					notes: notes,
				},
			],
		};

		try {
			const res = await fetch(`${BACKEND_HTTP}/api/prescriptions`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify(payload),
			});

			if (res.ok) {
				setPrescSuccess(true);
				setSelectedMed(null);
				setMedSearchQuery("");
				setDose("");
				setNotes("");
				fetchHistoryDetail(selectedPatientId, token);
				setTimeout(() => setPrescSuccess(false), 3000);
			}
		} catch (err) {
			console.error(err);
		}
	};

	const handleTogglePrescriptionStatus = async (prescriptionId: string, currentStatus: string) => {
		if (!token || !selectedPatientId) return;
		const nextStatus = currentStatus === "active" ? "inactive" : "active";

		// Optimistic update: flip status in local state immediately so the UI
		// responds instantly without any reload or re-fetch.
		setSelectedHistory((prev: any) => {
			if (!prev) return prev;
			return {
				...prev,
				prescriptions: prev.prescriptions?.map((presc: any) =>
					presc.id === prescriptionId ? { ...presc, status: nextStatus } : presc
				),
			};
		});

		try {
			const res = await fetch(`${BACKEND_HTTP}/api/prescriptions/${prescriptionId}`, {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({ status: nextStatus }),
			});
			if (!res.ok) {
				// Roll back to original status on failure
				setSelectedHistory((prev: any) => {
					if (!prev) return prev;
					return {
						...prev,
						prescriptions: prev.prescriptions?.map((presc: any) =>
							presc.id === prescriptionId ? { ...presc, status: currentStatus } : presc
						),
					};
				});
				console.error("Failed to update prescription status");
			}
		} catch (err) {
			// Roll back on network error too
			setSelectedHistory((prev: any) => {
				if (!prev) return prev;
				return {
					...prev,
					prescriptions: prev.prescriptions?.map((presc: any) =>
						presc.id === prescriptionId ? { ...presc, status: currentStatus } : presc
					),
				};
			});
			console.error("Error toggling prescription status:", err);
		}
	};

	const handleUpdatePrescription = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!token || !selectedPatientId || !editingPrescription) return;

		try {
			const res = await fetch(`${BACKEND_HTTP}/api/prescriptions/${editingPrescription.id}`, {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({
					dose: editDose,
					frequency: editFrequency,
					duration: editDuration,
					timing_instruction: editInstruction,
					notes: editNotes,
				}),
			});

			if (res.ok) {
				setEditingPrescription(null);
				fetchHistoryDetail(selectedPatientId, token, true);
			} else {
				console.error("Failed to update prescription details");
			}
		} catch (err) {
			console.error("Error updating prescription:", err);
		}
	};

	// Named Assistant Query logic

	/**
	 * Detect language from Unicode script ranges.
	 * Covers 12 major Indian languages + English fallback.
	 * Returns BCP-47 tag (for SpeechSynthesis) and ISO-639-1 code (for backend).
	 */
	const detectLanguage = (text: string): { bcp47: string; iso: string; name: string } => {
		// Devanagari — Hindi (hi) / Marathi (mr) / Sanskrit
		// We differentiate Marathi by common function words unique to it
		if (/[\u0900-\u097F]/.test(text)) {
			const marathiMarkers = /\b(आहे|नाही|आणि|कसा|काय|मराठी|होते|झाले|असेल)\b/;
			if (marathiMarkers.test(text)) return { bcp47: "mr-IN", iso: "mr", name: "Marathi" };
			return { bcp47: "hi-IN", iso: "hi", name: "Hindi" };
		}
		// Bengali / Assamese (same script — Assamese has unique chars ৰ ৱ)
		if (/[\u0980-\u09FF]/.test(text)) {
			if (/[\u09F0\u09F1]/.test(text)) return { bcp47: "as-IN", iso: "as", name: "Assamese" };
			return { bcp47: "bn-IN", iso: "bn", name: "Bengali" };
		}
		// Gurmukhi — Punjabi
		if (/[\u0A00-\u0A7F]/.test(text)) return { bcp47: "pa-IN", iso: "pa", name: "Punjabi" };
		// Gujarati
		if (/[\u0A80-\u0AFF]/.test(text)) return { bcp47: "gu-IN", iso: "gu", name: "Gujarati" };
		// Odia (Oriya)
		if (/[\u0B00-\u0B7F]/.test(text)) return { bcp47: "or-IN", iso: "or", name: "Odia" };
		// Tamil
		if (/[\u0B80-\u0BFF]/.test(text)) return { bcp47: "ta-IN", iso: "ta", name: "Tamil" };
		// Telugu
		if (/[\u0C00-\u0C7F]/.test(text)) return { bcp47: "te-IN", iso: "te", name: "Telugu" };
		// Kannada
		if (/[\u0C80-\u0CFF]/.test(text)) return { bcp47: "kn-IN", iso: "kn", name: "Kannada" };
		// Malayalam
		if (/[\u0D00-\u0D7F]/.test(text)) return { bcp47: "ml-IN", iso: "ml", name: "Malayalam" };
		// Urdu — Arabic/Nastaliq (Perso-Arabic + Arabic extended)
		if (/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text)) {
			return { bcp47: "ur-PK", iso: "ur", name: "Urdu" };
		}
		// Default — English
		return { bcp47: "en-US", iso: "en", name: "English" };
	};

	/**
	 * Per-language female voice name keywords for Web Speech API voice selection.
	 * Browser voice names vary by OS (Windows, macOS, Android, Chrome).
	 */
	const FEMALE_VOICE_KEYWORDS: Record<string, string[]> = {
		"hi": ["google हिन्दी", "lekha", "hindi female", "female"],
		"mr": ["google मराठी", "marathi female", "female"],
		"bn": ["google বাংলা", "bengali female", "female"],
		"as": ["assamese female", "female"],
		"pa": ["google ਪੰਜਾਬੀ", "punjabi female", "female"],
		"gu": ["google ગુજરાતી", "gujarati female", "female"],
		"or": ["odia female", "oriya female", "female"],
		"ta": ["google தமிழ்", "latha", "tamil female", "female"],
		"te": ["google తెలుగు", "telugu female", "female"],
		"kn": ["google ಕನ್ನಡ", "kannada female", "female"],
		"ml": ["google മലയാളം", "malayalam female", "female"],
		"ur": ["urdu female", "female"],
		"en": [
			"samantha", "victoria", "karen", "moira", "fiona", "tessa",
			"zira", "hazel", "susan", "google uk english female",
			"google us english", "female", "woman",
		],
	};

	/** Speak text aloud using a soft female voice that matches the detected language */
	const speakText = (text: string, bcp47: string = "en-US", iso: string = "en") => {
		if (typeof window === "undefined" || !window.speechSynthesis) return;

		window.speechSynthesis.cancel();

		// Strip markdown so speech sounds natural
		const cleanText = text.replace(/[*_`#\-]/g, "");
		const utterance = new SpeechSynthesisUtterance(cleanText);
		utterance.lang    = bcp47;
		utterance.rate    = 1.0;   // Clear conversational speed
		utterance.pitch   = 1.0;   // Standard natural tone
		utterance.volume  = 1.0;

		const voices   = window.speechSynthesis.getVoices();
		const keywords = FEMALE_VOICE_KEYWORDS[iso] ?? FEMALE_VOICE_KEYWORDS["en"];

		// 1. Match by language tag first, then keyword
		const langVoices = voices.filter((v) => v.lang.startsWith(bcp47.split("-")[0]));
		const femaleVoice =
			langVoices.find((v) =>
				keywords.some((kw) => v.name.toLowerCase().includes(kw.toLowerCase()))
			) ??
			langVoices[0] ??   // Any voice for the language (often female by default on mobile)
			voices.find((v) =>   // Last resort: any English female
				FEMALE_VOICE_KEYWORDS["en"].some((kw) => v.name.toLowerCase().includes(kw))
			) ??
			null;

		if (femaleVoice) utterance.voice = femaleVoice;
		window.speechSynthesis.speak(utterance);
	};

	const submitAssistantQuery = async (queryText: string, isVoice = false) => {
		if (!token || !selectedPatientId) return;

		// Cancel ongoing speech synthesis on new query
		if (typeof window !== "undefined" && window.speechSynthesis) {
			window.speechSynthesis.cancel();
		}

		// Resolve language: prioritize auto-detected regional script, otherwise fall back to dropdown selection.
		const detected = detectLanguage(queryText);
		let langIso = assistantLanguage;
		let langBcp47 = LANGUAGE_MAP[assistantLanguage]?.bcp47 || "en-US";

		if (detected.iso !== "en") {
			langIso = detected.iso;
			langBcp47 = detected.bcp47;
		}

		setAssistantStatus("querying");
		setAssistantChat((prev) => [...prev, { role: "user", content: queryText }]);

		try {
			const res = await fetch(`${BACKEND_HTTP}/api/histories/${selectedPatientId}/assistant`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({ query: queryText, language: langIso }),
			});

			if (res.ok) {
				const data = await res.json();
				const attName = selectedHistory?.attachments?.find((a: any) => a.id === data.open_attachment_id)?.original_name || null;
				setAssistantChat((prev) => [
					...prev,
					{ 
						role: "assistant", 
						content: data.answer, 
						attachmentId: data.open_attachment_id,
						attachmentName: attName
					}
				]);

				// Read output aloud if user submitted via voice query — use resolved language + female voice
				if (isVoice && data.answer) {
					speakText(data.answer, langBcp47, langIso);
				}

				if (data.open_attachment_id) {
					setPreviewAttachmentId(data.open_attachment_id);
				}
			} else {
				throw new Error("Assistant response failed");
			}
		} catch (err: any) {
			setAssistantChat((prev) => [
				...prev,
				{
					role: "assistant",
					content: `I'm sorry, I encountered an error searching this history: ${err.message}`,
				},
			]);
		} finally {
			setAssistantStatus("idle");
		}
	};

	const handleAssistantSubmit = async (e?: React.FormEvent) => {
		if (e) e.preventDefault();
		if (!assistantQuery.trim() || !token || !selectedPatientId) return;

		const query = assistantQuery;
		setAssistantQuery("");
		await submitAssistantQuery(query, false);
	};

	// Voice Query Recording Handler
	const startRecording = async () => {
		try {
			const s = await navigator.mediaDevices.getUserMedia({ audio: true });
			const mediaRecorder = new MediaRecorder(s);
			mediaRecorderRef.current = mediaRecorder;
			audioChunksRef.current = [];

			// --- Real-time pitch analyser via Web Audio API ---
			const audioCtx = new AudioContext();
			audioContextRef.current = audioCtx;
			const source = audioCtx.createMediaStreamSource(s);
			const analyser = audioCtx.createAnalyser();
			analyser.fftSize = 64; // 32 frequency bins — lightweight
			analyser.smoothingTimeConstant = 0.75;
			source.connect(analyser);
			analyserRef.current = analyser;

			const freqData = new Uint8Array(analyser.frequencyBinCount);
			const NUM_BARS = 96;

			const loop = () => {
				analyser.getByteFrequencyData(freqData);
				// Sample 96 evenly-spaced bins from the lower half (voice freq range)
				const bars: number[] = [];
				const step = Math.floor(freqData.length / NUM_BARS);
				for (let i = 0; i < NUM_BARS; i++) {
					const raw = freqData[i * step] ?? 0;
					// Normalise 0-255 → 5-100 (minimum 5% so bars are always visible)
					bars.push(Math.max(5, Math.round((raw / 255) * 100)));
				}
				setPitchBars(bars);
				rafRef.current = requestAnimationFrame(loop);
			};
			rafRef.current = requestAnimationFrame(loop);
			// ---------------------------------------------------

			mediaRecorder.ondataavailable = (event) => {
				if (event.data.size > 0) {
					audioChunksRef.current.push(event.data);
				}
			};

			mediaRecorder.onstop = async () => {
				const audioBlob = new Blob(audioChunksRef.current, { type: "audio/wav" });
				s.getTracks().forEach((track) => track.stop());

				setAssistantStatus("transcribing");

				const formData = new FormData();
				formData.append("audio", audioBlob, "query.wav");
				formData.append("language", assistantLanguage);

				try {
					const transRes = await fetch(`${BACKEND_HTTP}/api/assistant/transcribe`, {
						method: "POST",
						body: formData,
					});

					if (transRes.ok) {
						const transData = await transRes.json();
						if (transData.query && transData.query.trim()) {
							await submitAssistantQuery(transData.query, true);
						} else {
							setAssistantStatus("idle");
						}
					} else {
						setAssistantStatus("idle");
						let detail: string | undefined;
						try {
							const errBody = await transRes.json();
							detail = errBody?.detail || errBody?.error || JSON.stringify(errBody);
						} catch {
							detail = `HTTP ${transRes.status}`;
						}
						showToast("Voice transcription failed", detail);
					}
				} catch (err: any) {
					console.error("Transcription upload failed", err);
					setAssistantStatus("idle");
					showToast("Voice transcription failed", err?.message || "Network error");
				}
			};

			mediaRecorder.start();
			setIsRecording(true);
			setAssistantStatus("listening");
		} catch (err: any) {
			console.error("Mic permissions blocked", err);
			showToast("Microphone access denied", "Please allow microphone access in your browser settings.");
		}
	};

	const stopRecording = () => {
		// Stop rAF loop and close audio context
		if (rafRef.current !== null) {
			cancelAnimationFrame(rafRef.current);
			rafRef.current = null;
		}
		if (audioContextRef.current) {
			audioContextRef.current.close();
			audioContextRef.current = null;
		}
		analyserRef.current = null;
		setPitchBars(Array(96).fill(10));

		if (mediaRecorderRef.current && isRecording) {
			mediaRecorderRef.current.stop();
			setIsRecording(false);
		}
	};

	// WebRTC consult controls
	const handleStartVideoConsult = async () => {
		if (videoCallActive) {
			// End call
			try {
				if (selectedPatientId && token) {
					fetch(`${BACKEND_HTTP}/api/histories/${selectedPatientId}`, {
						method: "PUT",
						headers: {
							"Content-Type": "application/json",
							Authorization: `Bearer ${token}`,
						},
						body: JSON.stringify({ active_call_room_id: "" }),
					}).catch((e) => console.error("Failed to clear active call:", e));
				}
			} catch (e) {
				console.error("Failed to call end consult API:", e);
			}

			setVideoCallActive(false);
			setVideoCallRoomId(null);
			setShareLink(null);

			if (localStream) {
				try {
					localStream.getTracks().forEach((track) => {
						try { track.stop(); } catch (err) {}
					});
				} catch (e) {
					console.error("Failed to stop local stream tracks:", e);
				}
				setLocalStream(null);
			}
		} else {
			// Start call - create room first
			setVideoCallStarting(true);
			try {
				// Create room via API
				const roomRes = await fetch("/api/rooms", { method: "POST" });
				if (!roomRes.ok) throw new Error(`Could not create room (${roomRes.status})`);
				const room = await roomRes.json() as { room_id: string };
				const roomId = room.room_id;

				// Save active call room ID to history
				if (selectedPatientId && token) {
					const updateRes = await fetch(`${BACKEND_HTTP}/api/histories/${selectedPatientId}`, {
						method: "PUT",
						headers: {
							"Content-Type": "application/json",
							Authorization: `Bearer ${token}`,
						},
						body: JSON.stringify({ active_call_room_id: roomId }),
					});
					if (!updateRes.ok) throw new Error("Failed to notify patient of incoming call");
				}

				// Get media stream
				const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
				setLocalStream(s);

				// Set room ID and generate share link for patient
				setVideoCallRoomId(roomId);
				const link = `${origin}/online/patient/${roomId}`;
				setShareLink(link);

				// Activate video call
				setVideoCallActive(true);
			} catch (err: unknown) {
				console.error("Video consult failed", err);
				const message = err instanceof Error ? err.message : "Unknown error";
				showToast("Video call failed", message);
			} finally {
				setVideoCallStarting(false);
			}
		}
	};

	const handleToggleMic = () => {
		if (localStream) {
			const track = localStream.getAudioTracks()[0];
			if (track) {
				track.enabled = !track.enabled;
				setMicOn(track.enabled);
			}
		}
	};

	const handleToggleCam = () => {
		if (localStream) {
			const track = localStream.getVideoTracks()[0];
			if (track) {
				track.enabled = !track.enabled;
				setCamOn(track.enabled);
			}
		}
	};

	const flatPrescriptions = (selectedHistory?.prescriptions || []).flatMap((p: any) =>
		(p.items || []).map((item: any) => ({
			...item,
			id: p.id,
			status: p.status,
			created_at: p.created_at
		}))
	);

	if (!mounted || loadingDoctor || loadingPatients) {
		return (
			<div
				suppressHydrationWarning={true}
				className="min-h-screen flex flex-col items-center justify-center bg-white text-neutral-400 font-mono uppercase tracking-[0.12em] sm:tracking-[0.2em] text-[10px] sm:text-xs text-center px-6 py-4"
			>
				<span className="flex flex-col sm:flex-row gap-2 items-center justify-center">
					<span>Loading VITALVOICE Workspace</span>
					<span className="flex gap-1 items-center justify-center pl-1">
						<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_0ms]" />
						<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_200ms]" />
						<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_400ms]" />
					</span>
				</span>
				</div>
			)
		}

	return (
		<div
			suppressHydrationWarning={true}
			className="min-h-screen flex flex-col bg-white text-neutral-900 relative overflow-hidden"
		>
			<DotPattern
				className={cn(
					"[mask-image:radial-gradient(ellipse_at_top,white_30%,transparent_70%)]",
					"text-neutral-200/60"
				)}
				width={26}
				height={26}
				cr={0.8}
			/>

			{/* ── Error/Success Toast ── */}
			{toastError && (
				<div className="fixed bottom-5 right-5 z-[9999] max-w-sm w-full animate-in slide-in-from-bottom-4 fade-in duration-200">
					<div className="bg-neutral-950 text-white rounded-2xl shadow-xl border border-neutral-800 overflow-hidden">
						<div className="flex items-start gap-3 p-4">
							{toastError.type === "success" ? (
								<span className="mt-0.5 shrink-0 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
									<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
										<polyline points="20 6 9 17 4 12" />
									</svg>
								</span>
							) : (
								<span className="mt-0.5 shrink-0 flex h-5 w-5 items-center justify-center rounded-full bg-red-500/20 text-red-400">
									<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
										<line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
									</svg>
								</span>
							)}
							<div className="flex-1 min-w-0">
								<p className="text-[11px] font-bold text-white leading-tight">{toastError.title}</p>
								{toastError.detail && (
									<p className="mt-1 text-[10px] text-neutral-400 leading-relaxed break-words font-mono font-medium">
										{toastError.detail}
									</p>
								)}
							</div>
							<button
								onClick={() => setToastError(null)}
								className="shrink-0 ml-1 text-neutral-500 hover:text-white transition-colors"
								aria-label="Dismiss"
							>
								<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
									<line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
								</svg>
							</button>
						</div>
						<div className="h-[2px] bg-neutral-800">
							<div className="h-full bg-red-500 animate-[shrink_6s_linear_forwards]" />
						</div>
					</div>
				</div>
			)}

			{/* Header */}
			<header className="relative z-40 border-b border-neutral-100 bg-white/85 backdrop-blur-sm px-4 md:px-6 py-3.5 md:py-4 flex items-center justify-between gap-2">
				<div className="flex items-center gap-2 sm:gap-6 min-w-0">
					<Link href="/" className="flex items-center gap-1.5 font-['Space_Grotesk'] text-base font-bold tracking-tight shrink-0">
						<img
							src="/images/logo/logo.jpeg"
							alt="VITALVOICE Logo"
							className="h-5 w-5 rounded object-cover shrink-0"
						/>
						<span className="text-orange-500 ml-1">VITAL</span>
						<span className="text-neutral-900 -ml-1">VOICE</span>
					</Link>
					{loadingDoctor ? (
						<>
							<span className="h-4 w-px bg-neutral-200 shrink-0 block" />
							<div className="h-6 w-24 sm:w-36 rounded-full bg-neutral-100 animate-pulse block" />
						</>
					) : (doctorProfile && doctorProfile.name && doctorProfile.name.trim() !== "") ? (
						<>
							<span className="h-4 w-px bg-neutral-200 shrink-0 block" />
							<div className="text-[9px] sm:text-[10px] font-bold tracking-wider uppercase text-neutral-500 bg-neutral-50 border border-neutral-200/60 rounded-full px-2 sm:px-3 py-0.5 sm:py-1 flex items-center gap-1 sm:gap-1.5 shrink-0">
								<span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
								<span className="font-['Space_Grotesk'] text-neutral-700">
									{doctorProfile.name?.toLowerCase().startsWith("dr") ? doctorProfile.name : `Dr. ${doctorProfile.name}`}
								</span>
							</div>
						</>
					) : null}
				</div>

				<div className="hidden lg:flex items-center gap-4 shrink-0">
					{notifPermission !== "granted" && (
						<button
							onClick={requestNotificationPermission}
							className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 text-orange-600 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider hover:bg-orange-100 transition-colors whitespace-nowrap"
							title="Enable system popup notifications for ambulance and emergency calls"
						>
							🔔 Enable Popups
						</button>
					)}

					<button
						onClick={handleGenerateLink}
						className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-50 transition-colors whitespace-nowrap"
					>
						Generate Patient Link
					</button>

					<button
						onClick={handleLogout}
						className="rounded-lg bg-neutral-950 text-white px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors whitespace-nowrap"
					>
						Sign Out
					</button>
				</div>
			</header>

			{/* Sticky Critical Ambulance Emergency Alert Banner */}
			{activeEmergencyAlert && (
				<div className="relative z-50 bg-red-600 text-white px-4 md:px-6 py-3 shadow-xl animate-in slide-in-from-top duration-300">
					<div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
						<div className="flex items-start md:items-center gap-3">
							<div className="relative flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-lg shrink-0">
								<span className="absolute inset-0 rounded-full bg-white/30 animate-ping" />
								🚨
							</div>
							<div>
								<div className="font-bold text-sm font-['Space_Grotesk'] uppercase tracking-wider flex items-center gap-2">
									<span>EMERGENCY: AMBULANCE CALLED BY {activeEmergencyAlert.patient_name || "PATIENT"}</span>
									<span className="text-[9px] bg-white text-red-700 px-2 py-0.5 rounded font-black font-mono">CRITICAL</span>
								</div>
								<p className="text-xs text-red-100 mt-0.5 leading-snug font-mono">
									Location/Notes: {activeEmergencyAlert.location || "Patient Dashboard Emergency Request"}
									{activeEmergencyAlert.contact_number && ` | Contact: ${activeEmergencyAlert.contact_number}`}
								</p>
							</div>
						</div>
						<div className="flex items-center gap-2 shrink-0">
							{activeEmergencyAlert.history_id && (
								<button
									onClick={() => {
										setSelectedPatientId(activeEmergencyAlert.history_id);
										setActiveTab("summary");
									}}
									className="bg-white hover:bg-neutral-100 text-red-700 px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors shadow-sm"
								>
									View Patient
								</button>
							)}
							<a
								href="tel:108"
								className="bg-red-950 hover:bg-black text-white px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors border border-red-400/40"
							>
								Call 108
							</a>
							<button
								onClick={() => setActiveEmergencyAlert(null)}
								className="text-red-200 hover:text-white px-2 py-1 text-xs font-bold uppercase tracking-wider transition-colors ml-1"
							>
								Dismiss
							</button>
						</div>
					</div>
				</div>
			)}

			{/* Pre-screening Link Modal */}
			{linkToken && (
				<div className="fixed inset-0 left-0 top-0 w-screen h-screen z-50 flex items-center justify-center bg-black/35 backdrop-blur-sm p-4">
					<div className="bg-white border border-neutral-200 rounded-xl p-6 max-w-md w-full shadow-lg">
						<h3 className="text-lg font-bold font-['Space_Grotesk'] mb-2">Shareable Pre-Screening Link</h3>
						<p className="text-xs text-neutral-500 mb-4">
							Send this unguessable private link to the patient. They can complete their pre-screening checkup immediately without traditional signup.
						</p>
						<div className="space-y-4">
							<input
								type="text"
								readOnly
								value={`${origin}/pre-screening/${linkToken}`}
								className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-mono select-all bg-neutral-50 focus:outline-none"
							/>
							<div className="flex justify-end gap-2 border-t border-neutral-100 pt-4">
								<button
									onClick={() => setLinkToken(null)}
									className="rounded-lg border border-neutral-200 bg-white text-neutral-600 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-50 transition-colors"
								>
									Close
								</button>
								<button
									onClick={() => {
										const url = `${window.location.origin}/pre-screening/${linkToken}`;
										copyToClipboard(url);
										setCopiedModalLink(true);
										setTimeout(() => setCopiedModalLink(false), 2000);
										showToast("Link copied", "Pre-screening link copied to clipboard", "success");
									}}
									className="rounded-lg bg-neutral-950 text-white px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors min-w-[90px]"
								>
									{copiedModalLink ? "Copied!" : "Copy Link"}
								</button>
							</div>
						</div>
					</div>
				</div>
			)}

			{/* Main Grid */}
			<div className="flex-1 grid grid-cols-1 lg:grid-cols-[280px_1fr] overflow-hidden min-h-0">
				{/* Sidebar: Patient List */}
				<aside className={cn("border-r border-neutral-100 bg-neutral-50/40 p-4 md:p-5 flex flex-col gap-4 z-10", selectedPatientId ? "hidden lg:flex" : "flex")}>
					<div className="flex items-center justify-between">
						<span className="text-[10px] font-bold tracking-[0.25em] uppercase text-neutral-400">
							Patient Pre-screenings
						</span>
					</div>

					{/* Emergency Triage System Reference Card */}
					<details className="bg-white border border-neutral-200/80 rounded-xl p-3 shadow-xs group transition-all">
						<summary className="text-[10px] font-bold tracking-[0.12em] uppercase text-neutral-600 cursor-pointer select-none outline-none flex items-center justify-between font-['Space_Grotesk']">
							<span className="flex items-center gap-1.5">
								<span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
								Emergency Triage System
							</span>
							<span className="text-[9px] text-neutral-400 group-open:rotate-180 transition-transform">▼</span>
						</summary>
						<div className="mt-2.5 space-y-1.5 text-[10px]">
							<div className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-800">
								<div className="font-bold flex items-center justify-between">
									<span>🔴 RED - Most Critical</span>
									<span className="text-[8px] bg-red-600 text-white px-1 rounded uppercase">Immediate</span>
								</div>
								<div className="text-[9px] opacity-80 mt-0.5">Immediate Care Required (Ambulance / Critical)</div>
							</div>
							<div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
								<div className="font-bold flex items-center justify-between">
									<span>🟡 YELLOW - Less Critical</span>
									<span className="text-[8px] bg-amber-500 text-white px-1 rounded uppercase">Urgent</span>
								</div>
								<div className="text-[9px] opacity-80 mt-0.5">In-Hospital Treatment Required</div>
							</div>
							<div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
								<div className="font-bold flex items-center justify-between">
									<span>🟢 GREEN - Ambulatory</span>
									<span className="text-[8px] bg-emerald-600 text-white px-1 rounded uppercase">Stable</span>
								</div>
								<div className="text-[9px] opacity-80 mt-0.5">No Life / Limb Threatening Injury</div>
							</div>
							<div className="p-2 rounded-lg bg-neutral-900 text-neutral-100">
								<div className="font-bold flex items-center justify-between">
									<span>⚫ BLACK - Moribund/Deceased</span>
									<span className="text-[8px] bg-neutral-700 text-white px-1 rounded uppercase">Expectant</span>
								</div>
								<div className="text-[9px] opacity-80 mt-0.5">Unresponsive or Moribund</div>
							</div>
						</div>
					</details>

					<div className="flex-1 overflow-y-auto min-h-0 space-y-2 pr-1 no-scrollbar">
						{loadingPatients ? (
							<div className="space-y-2">
								{Array.from({ length: 4 }).map((_, i) => (
									<div key={i} className="rounded-xl border border-neutral-200/60 bg-white p-4 animate-pulse">
										<div className="h-3.5 w-3/5 rounded bg-neutral-200" />
										<div className="flex items-center justify-between mt-3">
											<div className="h-2.5 w-2/5 rounded bg-neutral-100" />
											<div className="h-2.5 w-1/5 rounded bg-neutral-100" />
										</div>
									</div>
								))}
							</div>
						) : patients.length === 0 ? (
							<div className="text-xs text-neutral-400 text-center py-8">
								No patient entries yet. Use the share button above to generate a link.
							</div>
						) : (
							<div className="space-y-2">
								{patients.map((p) => {
									const active = selectedPatientId === p.id;
									const hasAmbulanceAlert = ambulanceAlerts.some((a) => a.history_id === p.id);
									const triage = getTriageInfo(p);
									return (
										<div
											key={p.id}
											onClick={() => setSelectedPatientId(p.id)}
											className={cn(
												"cursor-pointer rounded-xl border p-3 sm:p-4 transition-all duration-200 relative overflow-hidden",
												hasAmbulanceAlert
													? "border-red-500 bg-red-50/30 ring-2 ring-red-500/20"
													: active
													? "border-orange-500 bg-orange-50/20"
													: "border-neutral-200/60 bg-white hover:border-neutral-300"
											)}
										>
											<div className="flex items-center justify-between gap-1">
												<div className="font-semibold text-sm text-neutral-900 truncate">{p.patient_name}</div>
												<div className="flex items-center gap-1 shrink-0">
													<span className={cn("text-[9px] font-black px-1.5 py-0.5 rounded border uppercase tracking-wider", triage.badgeBg)}>
														{triage.code}
													</span>
													{hasAmbulanceAlert && (
														<span className="bg-red-600 text-white text-[9px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider animate-pulse">
															🚨 AMBULANCE
														</span>
													)}
												</div>
											</div>
											<div className="flex items-center justify-between mt-2 text-[10px]">
												<span className="font-mono text-neutral-400 uppercase tracking-wider">
													{p.condition_category || "General Checkup"}
												</span>
												<span className="text-neutral-500 font-semibold">
													{p.access_status === "accepted" ? (
														<span className="text-emerald-500">Authorized</span>
													) : p.access_status === "pending" ? (
														<span className="text-amber-500">Pending</span>
													) : (
														<span className="text-red-500">No Access</span>
													)}
												</span>
											</div>
										</div>
									);
								})}
							</div>
						)}
					</div>

					{/* Sidebar Footer for Mobile: Stacked Action Buttons */}
					<div className="mt-auto border-t border-neutral-200/60 pt-4 flex flex-col gap-2 lg:hidden">
						<button
							onClick={handleGenerateLink}
							className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-50 transition-colors"
						>
							Generate Patient Link
						</button>
						<button
							onClick={handleLogout}
							className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-neutral-950 text-white px-3.5 py-2.5 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors"
						>
							Sign Out
						</button>
					</div>
				</aside>

				{/* Main Content Area */}
				<main className={cn("flex flex-col min-w-0 overflow-y-auto relative z-10", selectedPatientId ? "flex" : "hidden lg:flex")}>
					{!selectedPatientId ? (
						<div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-neutral-400">
							<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
								<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
								<circle cx="9" cy="7" r="4" />
								<path d="M22 21v-2a4 4 0 0 0-3-3.87" />
								<path d="M16 3.13a4 4 0 0 1 0 7.75" />
							</svg>
							<span className="mt-3 font-semibold text-sm text-neutral-500">No Patient Selected</span>
							<p className="text-xs text-neutral-400 max-w-[260px] mt-1.5 leading-relaxed">
								Select a patient pre-screening history from the sidebar to review the timeline, clinical features, and consult.
							</p>
						</div>
					) : loading ? (
						<div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
							<div className="text-[10px] sm:text-xs font-mono uppercase tracking-[0.12em] sm:tracking-[0.25em] text-neutral-400 flex flex-col sm:flex-row items-center gap-2">
								<span>Retrieving pre-screening records</span>
								<span className="flex gap-1 items-center justify-center pl-1">
									<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_0ms]" />
									<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_200ms]" />
									<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_400ms]" />
								</span>
							</div>
						</div>
					) : selectedHistory && !selectedHistory.access_granted ? (
						/* Minimal information with access request flow */
						<div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
							<button
								onClick={() => setSelectedPatientId(null)}
								className="lg:hidden inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-neutral-500 hover:text-neutral-900 mb-6 border border-neutral-200 bg-white px-3 py-1.5 rounded-lg whitespace-nowrap"
							>
								← Back to Patients
							</button>
							<span className="text-neutral-400 font-bold uppercase tracking-wider text-[10px] mb-2">
								Consent Required
							</span>
							<h3 className="text-xl font-bold font-['Space_Grotesk'] text-neutral-900 mb-1">
								Access to {selectedHistory.patient_name}'s Record is Protected
							</h3>
							<p className="text-xs text-neutral-500 max-w-sm mt-1 mb-6 leading-relaxed">
								To protect patient privacy, you must request permission to view clinical transcripts, speech biomarkers, and reports. The patient will accept the request on their page.
							</p>

							{selectedHistory.access_status === "pending" ? (
								<button
									disabled
									className="rounded-lg bg-amber-500/10 text-amber-600 border border-amber-200 px-6 py-2.5 text-xs font-bold uppercase tracking-wider"
								>
									Access Request Pending Acceptance
								</button>
							) : (
								<button
									onClick={() => handleRequestAccess(selectedHistory.id)}
									className="rounded-lg bg-neutral-950 text-white px-6 py-2.5 text-xs font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors"
								>
									Send Access Request
								</button>
							)}
						</div>
					) : selectedHistory ? (
						/* Full patient pre-screening workspace */
						<div className="flex-1 flex flex-col min-h-0">
							{/* Patient Header Details */}
							<div className="border-b border-neutral-100 bg-neutral-50/30 px-6 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
								<div className="flex flex-col gap-2">
									<div className="flex items-center gap-3">
										<button
											onClick={() => setSelectedPatientId(null)}
											className="lg:hidden inline-flex items-center justify-center p-2 rounded-lg border border-neutral-200 bg-white text-neutral-500 hover:text-neutral-900 transition-colors shrink-0"
											aria-label="Back to Patients"
										>
											<svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
												<path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
											</svg>
										</button>
										{isEditingPatient ? (
											<form id="edit-patient-form" onSubmit={handleUpdatePatientProfile} className="flex flex-wrap items-end gap-3">
												<div>
													<label className="block text-[8px] font-bold text-neutral-400 uppercase tracking-wider mb-0.5">
														Edit Patient Name
													</label>
													<input
														type="text"
														required
														value={editPatientName}
														onChange={(e) => setEditPatientName(e.target.value)}
														className="rounded-lg border border-neutral-200 px-2.5 py-1 text-xs focus:border-neutral-900 focus:outline-none bg-white min-w-[180px] w-full sm:w-auto"
													/>
												</div>
												<div>
													<label className="block text-[8px] font-bold text-neutral-400 uppercase tracking-wider mb-0.5">
														Update Aadhaar ID
													</label>
													<input
														type="text"
														value={editPatientAadhaar}
														onChange={(e) => setEditPatientAadhaar(e.target.value.replace(/\D/g, "").slice(0, 12))}
														placeholder="12-digit number"
														className="rounded-lg border border-neutral-200 px-2.5 py-1 text-xs focus:border-neutral-900 focus:outline-none bg-white min-w-[150px] w-full sm:w-auto"
													/>
												</div>
											</form>
										) : (
											<div className="flex flex-wrap items-center gap-2.5">
												<h2 className="text-xl sm:text-2xl font-bold font-['Space_Grotesk'] text-neutral-900 tracking-tight leading-none">
													{selectedHistory.patient_name}
												</h2>
												<span className="inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200/50 shrink-0">
													<span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
													Authorized
												</span>
											</div>
										)}
									</div>

									{!isEditingPatient && (
										<div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-1 text-[10px] text-neutral-500 font-medium font-mono">
											<span className="flex items-center gap-1">
												<svg className="w-3.5 h-3.5 text-neutral-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
													<path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
												</svg>
												<span>Topic: {selectedHistory.condition_category || "General Checkup"}</span>
											</span>
											<span className="text-neutral-300 hidden sm:inline">·</span>
											<span className="flex items-center gap-1">
												<svg className="w-3.5 h-3.5 text-neutral-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
													<path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
												</svg>
												<span>
													Updated: {new Date(selectedHistory.last_update).toLocaleDateString()} at {new Date(selectedHistory.last_update).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
												</span>
											</span>
										</div>
									)}

									{!isEditingPatient && (
										<div className="flex flex-wrap items-center gap-2 mt-2 pt-2 border-t border-neutral-100">
											<span className="text-[9px] font-bold uppercase tracking-wider text-neutral-400 font-mono">Set Triage:</span>
											<div className="flex flex-wrap items-center gap-1">
												<button
													type="button"
													onClick={() => handleUpdateTriage(selectedHistory.id, "RED")}
													className={cn(
														"px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider transition-all border cursor-pointer",
														getTriageInfo(selectedHistory).code === "RED"
															? "bg-red-600 text-white border-red-700 shadow-2xs ring-2 ring-red-400/40"
															: "bg-white text-red-600 border-red-200 hover:bg-red-50"
													)}
												>
													🔴 RED
												</button>
												<button
													type="button"
													onClick={() => handleUpdateTriage(selectedHistory.id, "YELLOW")}
													className={cn(
														"px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider transition-all border cursor-pointer",
														getTriageInfo(selectedHistory).code === "YELLOW"
															? "bg-amber-500 text-white border-amber-600 shadow-2xs ring-2 ring-amber-400/40"
															: "bg-white text-amber-600 border-amber-200 hover:bg-amber-50"
													)}
												>
													🟡 YELLOW
												</button>
												<button
													type="button"
													onClick={() => handleUpdateTriage(selectedHistory.id, "GREEN")}
													className={cn(
														"px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider transition-all border cursor-pointer",
														getTriageInfo(selectedHistory).code === "GREEN"
															? "bg-emerald-600 text-white border-emerald-700 shadow-2xs ring-2 ring-emerald-400/40"
															: "bg-white text-emerald-600 border-emerald-200 hover:bg-emerald-50"
													)}
												>
													🟢 GREEN
												</button>
												<button
													type="button"
													onClick={() => handleUpdateTriage(selectedHistory.id, "BLACK")}
													className={cn(
														"px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider transition-all border cursor-pointer",
														getTriageInfo(selectedHistory).code === "BLACK"
															? "bg-neutral-900 text-white border-neutral-950 shadow-2xs ring-2 ring-neutral-700/40"
															: "bg-white text-neutral-800 border-neutral-300 hover:bg-neutral-100"
													)}
												>
													⚫ BLACK
												</button>
											</div>
										</div>
									)}
								</div>

								<div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
									{isEditingPatient ? (
										<>
											<button
												type="submit"
												form="edit-patient-form"
												className="w-full sm:w-auto inline-flex justify-center items-center rounded-lg bg-neutral-950 text-white px-4 py-2.5 sm:py-2 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors whitespace-nowrap"
											>
												Save Details
											</button>
											<button
												type="button"
												onClick={() => {
													console.log("[DEBUG] Cancel button clicked");
													setIsEditingPatient(false);
													setEditPatientName(selectedHistory.patient_name || "");
												}}
												className="w-full sm:w-auto inline-flex justify-center items-center rounded-lg border border-neutral-200 bg-white text-neutral-600 px-4 py-2.5 sm:py-2 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-50 transition-colors whitespace-nowrap"
											>
												Cancel
											</button>
										</>
									) : (
										<>
											<button
												onClick={handleCopyPatientLink}
												className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-700 px-4 py-2.5 sm:py-2 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-50 transition-colors whitespace-nowrap"
											>
												{copiedLink ? (
													<>
														<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="text-emerald-500">
															<polyline points="20 6 9 17 4 12" />
														</svg>
														<span className="text-emerald-600">Copied!</span>
													</>
												) : (
													<>
														<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
															<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
															<path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
														</svg>
														<span>Copy Link</span>
													</>
												)}
											</button>
											<button
												onClick={() => {
													console.log("[DEBUG] Edit Profile clicked -> setting true");
													setIsEditingPatient(true);
												}}
												className="w-full sm:w-auto inline-flex justify-center items-center rounded-lg border border-neutral-200 bg-white text-neutral-700 px-4 py-2.5 sm:py-2 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-50 transition-colors whitespace-nowrap"
											>
												Edit Profile
											</button>
											<button
												onClick={handleDeletePatient}
												className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 px-4 py-2.5 sm:py-2 text-[10px] font-bold uppercase tracking-wider hover:bg-red-100 transition-colors whitespace-nowrap"
											>
												<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
													<polyline points="3 6 5 6 21 6" />
													<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
												</svg>
												<span>Delete Patient</span>
											</button>
											<button
												onClick={handleStartVideoConsult}
												disabled={videoCallStarting}
												className={cn(
													"w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 sm:py-2 text-[10px] font-bold uppercase tracking-wider transition-colors whitespace-nowrap",
													videoCallActive
														? "bg-red-500 text-white hover:bg-red-600"
														: "bg-orange-500 text-white hover:bg-orange-600",
													videoCallStarting && "opacity-75 cursor-not-allowed"
												)}
											>
												{videoCallStarting ? (
													<>
														<svg className="animate-spin -ml-1 mr-1 h-3 w-3 text-white" fill="none" viewBox="0 0 24 24">
															<circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
															<path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
														</svg>
														<span>Starting...</span>
													</>
												) : (
													<span>{videoCallActive ? "Disconnect Consult" : "Start Video Consult"}</span>
												)}
											</button>
										</>
									)}
								</div>
							</div>

							{/* Video Consult Box */}
							{videoCallActive && (
								<div className="border-b border-neutral-100 bg-neutral-900 py-4 flex justify-center">
									<div className="max-w-[480px] w-full mx-auto bg-neutral-950 rounded-xl overflow-hidden shadow-lg border border-neutral-800">
										{shareLink && (
											<div className="border-b border-white/10 px-4 py-3 bg-black/50">
												<div className="flex flex-col gap-2">
													<div className="flex items-center gap-2 text-white">
														<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-orange-400">
															<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
															<circle cx="9" cy="7" r="4" />
															<path d="M23 21v-2a4 4 0 0 0-3-3.87" />
															<path d="M16 3.13a4 4 0 0 1 0 7.75" />
														</svg>
														<span className="text-[10px] font-bold uppercase tracking-wider text-orange-400">Room Code: {videoCallRoomId}</span>
													</div>
													<div className="text-[9px] text-neutral-400">Share this link with the patient:</div>
													<div className="flex items-center gap-2">
														<input
															type="text"
															value={shareLink}
															readOnly
															className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-[9px] font-mono text-white flex-1 min-w-0 truncate"
															aria-label="Video call share link"
														/>
														<button
															onClick={() => {
																navigator.clipboard.writeText(shareLink);
																showToast("Link copied", "Patient join link copied to clipboard", "success");
															}}
															className="rounded-lg bg-orange-500 text-black px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider hover:bg-orange-400 transition-colors whitespace-nowrap"
														>
															Copy Link
														</button>
													</div>
												</div>
											</div>
										)}
										<ClinicianVideoPanel
											selfStream={localStream}
											peerStream={videoState.remoteStream}
											peerPresent={videoState.peerPresent}
											signalingConnected={videoState.signalingConnected}
											peerConnected={videoState.peerConnected}
											micOn={micOn}
											camOn={camOn}
											camAvailable={true}
											onToggleMic={handleToggleMic}
											onToggleCam={handleToggleCam}
										/>
									</div>
								</div>
							)}

							{/* Tab Navigation */}
							<div className="border-b border-neutral-100 px-4 md:px-6 grid grid-cols-4 gap-2 md:flex md:items-center md:gap-6 bg-white select-none">
								{([
									{ id: "summary", label: "Summary Review", shortLabel: "Summary" },
									{ id: "prescribe", label: "Prescribe Medicine", shortLabel: "Prescribe" },
									{ id: "assistant", label: `${ASSISTANT_NAME}`, shortLabel: "Assistant" },
									{ id: "timeline", label: "Timeline & Observations", shortLabel: "Timeline" },
								] as const).map((tab) => {
									const active = activeTab === tab.id;
									return (
										<button
											key={tab.id}
											onClick={() => setActiveTab(tab.id)}
											className={cn(
												"py-3 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider border-b-2 -mb-px transition-all shrink-0 text-center flex justify-center items-center",
												active ? "border-orange-500 text-orange-500" : "border-transparent text-neutral-400 hover:text-neutral-900"
											)}
										>
											<span className="hidden sm:inline">{tab.label}</span>
											<span className="sm:hidden">{tab.shortLabel}</span>
										</button>
									);
								})}
							</div>

							{/* Workspace Panel */}
							<div className="flex-1 p-6 overflow-y-auto">
								{activeTab === "summary" && (
									<div className="space-y-6">
										{selectedHistory.report ? (
											<div className="bg-white border border-neutral-200/80 rounded-2xl p-6 shadow-sm space-y-6">
												<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-100 pb-4">
													<div>
														<h3 className="text-base font-bold font-['Space_Grotesk'] text-neutral-900 leading-tight">
															Clinical Pre-Consult Report Summary
														</h3>
													</div>
													<div className="flex items-center gap-2 shrink-0">
														<span className={cn(
															"text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0 whitespace-nowrap",
															viewedPatientIds.includes(selectedPatientId || "")
																? "bg-emerald-50 border-emerald-100 text-emerald-700"
																: "bg-amber-50 border-amber-100 text-amber-700"
														)}>
															{viewedPatientIds.includes(selectedPatientId || "") ? "✓ Viewed" : "● Unviewed"}
														</span>
													</div>
												</div>

												<div className="prose prose-sm max-w-none text-neutral-700 leading-relaxed font-sans bg-neutral-50/50 p-5 border border-neutral-100 rounded-xl min-h-[250px] text-xs">
													{renderMarkdown(selectedHistory.report)}
												</div>

												<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-neutral-100 pt-4">
													<span className="text-[10px] text-neutral-400">
														Marking viewed will automatically navigate you to the next patient's summary.
													</span>
													<button
														onClick={() => selectedPatientId && markSummaryAsViewed(selectedPatientId)}
														className="self-end sm:self-auto shrink-0 rounded-lg bg-neutral-950 text-white px-5 py-2.5 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors whitespace-nowrap flex items-center gap-1.5"
													>
														<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
															<polyline points="20 6 9 17 4 12" />
														</svg>
														<span>Mark as Viewed &amp; Next</span>
													</button>
												</div>
											</div>
										) : (
											<div className="bg-white border border-neutral-200/80 rounded-2xl p-8 shadow-sm text-center">
												<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto text-neutral-300 mb-3">
													<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
													<polyline points="14 2 14 8 20 8" />
													<line x1="16" y1="13" x2="8" y2="13" />
													<line x1="16" y1="17" x2="8" y2="17" />
													<polyline points="10 9 9 9 8 9" />
												</svg>
												<h3 className="text-sm font-bold text-neutral-800 font-['Space_Grotesk'] mb-1">
													No Summary Generated Yet
												</h3>
												<p className="text-xs text-neutral-400 max-w-sm mx-auto leading-relaxed mb-4">
													This patient does not have an AI pre-consultation summary report. Generate one now by clicking below.
												</p>
												<div className="flex flex-wrap items-center justify-center gap-3">
													<button
														onClick={handleGenerateAISummary}
														disabled={loading}
														className="rounded-lg bg-orange-600 hover:bg-orange-700 text-white px-5 py-2.5 text-[10px] font-bold uppercase tracking-wider transition-all inline-flex items-center gap-1.5 active:scale-95 disabled:opacity-50 select-none cursor-pointer"
													>
														{loading ? (
															<>
																<svg className="animate-spin h-3.5 w-3.5 text-white animate-spin" fill="none" viewBox="0 0 24 24">
																	<circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
																	<path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
																</svg>
																<span>Generating Summary...</span>
															</>
														) : (
															<>
																<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
																	<path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
																</svg>
																<span>Generate AI Summary &amp; Topic</span>
															</>
														)}
													</button>
													{(() => {
														const patientsWithSummaries = patients.filter((p: any) => p.has_summary && p.id !== selectedPatientId);
														if (patientsWithSummaries.length > 0) {
															return (
																<button
																	onClick={() => setSelectedPatientId(patientsWithSummaries[0].id)}
																	className="rounded-lg border border-neutral-200 hover:border-neutral-300 bg-white text-neutral-700 px-4 py-2 text-[10px] font-bold uppercase tracking-wider transition-colors inline-flex items-center gap-1.5"
																>
																	<span>Jump to {patientsWithSummaries[0].patient_name}'s Summary</span>
																	<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
																		<polyline points="9 18 15 12 9 6" />
																	</svg>
																</button>
															);
														}
														return null;
													})()}
												</div>
											</div>
										)}
									</div>
								)}

								{activeTab === "timeline" && (
									<div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
										{/* Timeline & Symptoms */}
										<div className="lg:col-span-2 space-y-6">
											<div>
												<h3 className="text-xs font-bold tracking-widest uppercase text-neutral-400 mb-4">
													Structured Timeline
												</h3>
												{(!selectedHistory.timeline || selectedHistory.timeline.length === 0) ? (
													<div className="text-xs text-neutral-400 p-4 border border-dashed border-neutral-200 rounded-xl text-center">
														No timeline events parsed yet.
													</div>
												) : (
													<div className="relative border-l border-neutral-100 pl-4 space-y-4">
														{selectedHistory.timeline.map((item: any, i: number) => {
															const prevItem = i > 0 ? selectedHistory.timeline[i - 1] : null;
															const showDateHeader = !prevItem || new Date(prevItem.timestamp).toDateString() !== new Date(item.timestamp).toDateString();
															const aiQuestion = getAIQuestionForEvent(item, i);

															return (
																<React.Fragment key={item.id || i}>
																	{showDateHeader && (
																		<div className="relative py-1 first:pt-0 -ml-4 pl-4 mb-2">
																			<span className="absolute -left-[18px] top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-neutral-300 ring-4 ring-white" />
																			<div className="text-[10px] font-extrabold uppercase tracking-widest text-neutral-400 font-mono">
																				{new Date(item.timestamp).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}
																			</div>
																		</div>
																	)}
																	<div className="relative">
																		{/* Dot */}
																		<span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-orange-500 ring-4 ring-white" />
																		<div className="text-[10px] font-mono text-neutral-400">
																			{new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
																		</div>

																		{/* AI Question */}
																		{aiQuestion && (
																			<div className="mt-1.5 text-xs text-neutral-500 bg-neutral-50/80 border border-neutral-100 rounded-lg p-2 max-w-xl">
																				<span className="font-bold text-neutral-400 text-[9px] uppercase tracking-wider block mb-0.5">AI Question</span>
																				<p className="italic text-neutral-600">"{aiQuestion}"</p>
																			</div>
																		)}

																		{/* Patient Transcript Response */}
																		<div className={cn("mt-1.5", aiQuestion ? "pl-2 border-l-2 border-neutral-200/50" : "")}>
																			{aiQuestion && (
																				<span className="font-bold text-orange-500 text-[9px] uppercase tracking-wider block mb-0.5">Patient Response</span>
																			)}
																			<p className="text-sm font-medium text-neutral-800 leading-relaxed">
																				"{item.transcript}"
																			</p>
																		</div>

																		{item.symptom && (
																			<div className="mt-1.5 flex flex-wrap gap-2">
																				<span className="inline-flex items-center gap-1 rounded bg-neutral-100 px-2 py-0.5 text-[9px] font-bold text-neutral-600 font-mono">
																					Symptom: {item.symptom}
																				</span>
																				{item.severity && (
																					<span className="inline-flex items-center gap-1 rounded bg-neutral-100 px-2 py-0.5 text-[9px] font-bold text-neutral-600 font-mono">
																						Severity: {item.severity}/10
																					</span>
																				)}
																				{item.temperature && (
																					<span className="inline-flex items-center gap-1 rounded bg-neutral-100 px-2 py-0.5 text-[9px] font-bold text-neutral-600 font-mono">
																						Temp: {item.temperature}°C
																					</span>
																				)}
																			</div>
																		)}
																	</div>
																</React.Fragment>
															);
														})}
													</div>
												)}
											</div>

											{/* AI Pre-Consultation Summary Report */}
											{selectedHistory.report && (
												<div className="border border-neutral-200/80 rounded-xl p-5 bg-neutral-50/20">
													<h3 className="text-xs font-bold tracking-widest uppercase text-neutral-400 mb-3">
														Clinical Pre-Consult Report Summary
													</h3>
													<div className="prose prose-xs max-w-none text-xs text-neutral-700 leading-relaxed font-sans">
														{renderMarkdown(selectedHistory.report)}
													</div>
												</div>
											)}
										</div>

										{/* Voice Biomarkers & Attachments */}
										<div className="space-y-6">
											{/* Voice Signals */}
											<div>
												<h3 className="text-xs font-bold tracking-widest uppercase text-neutral-400 mb-3">
													Vocal Signals observations
												</h3>
												{selectedHistory.timeline && selectedHistory.timeline.length > 0 && selectedHistory.timeline[selectedHistory.timeline.length - 1].voice_signal ? (
													(() => {
														const signal = selectedHistory.timeline[selectedHistory.timeline.length - 1].voice_signal;
														return (
															<div className="border border-neutral-200/80 rounded-xl p-4 bg-white space-y-4">
																<div className="grid grid-cols-3 gap-2 text-center">
																	<div className={cn(
																		"p-2 border rounded-lg",
																		signal.arousal > 0.6 ? "bg-red-50/60 border-red-200 text-red-700" :
																		signal.arousal < 0.4 ? "bg-emerald-50/60 border-emerald-200 text-emerald-700" :
																		"bg-amber-50/60 border-amber-200 text-amber-700"
																	)}>
																		<div className="text-[9px] font-mono uppercase opacity-70">Arousal</div>
																		<div className="text-xs font-black mt-1">
																			{signal.arousal > 0.6 ? "HIGH" : signal.arousal < 0.4 ? "LOW" : "MEDIUM"}
																		</div>
																	</div>
																	<div className={cn(
																		"p-2 border rounded-lg",
																		signal.valence < 0.4 ? "bg-red-50/60 border-red-200 text-red-700" :
																		signal.valence > 0.6 ? "bg-emerald-50/60 border-emerald-200 text-emerald-700" :
																		"bg-amber-50/60 border-amber-200 text-amber-700"
																	)}>
																		<div className="text-[9px] font-mono uppercase opacity-70">Valence</div>
																		<div className="text-xs font-black mt-1">
																			{signal.valence > 0.6 ? "HIGH" : signal.valence < 0.4 ? "LOW" : "MEDIUM"}
																		</div>
																	</div>
																	<div className={cn(
																		"p-2 border rounded-lg",
																		signal.dominance < 0.4 ? "bg-red-50/60 border-red-200 text-red-700" :
																		signal.dominance > 0.6 ? "bg-emerald-50/60 border-emerald-200 text-emerald-700" :
																		"bg-amber-50/60 border-amber-200 text-amber-700"
																	)}>
																		<div className="text-[9px] font-mono uppercase opacity-70">Dominance</div>
																		<div className="text-xs font-black mt-1">
																			{signal.dominance > 0.6 ? "HIGH" : signal.dominance < 0.4 ? "LOW" : "MEDIUM"}
																		</div>
																	</div>
																</div>

																<div className="space-y-2.5 text-xs">
																	<div className="flex justify-between items-center border-b border-neutral-50 pb-2">
																		<span className="text-neutral-400">RMS Vocal Energy</span>
																		<span className={cn(
																			"font-bold px-2 py-0.5 rounded-full text-[10px]",
																			signal.energy > 0.15 ? "text-red-700 bg-red-50" : "text-emerald-700 bg-emerald-50"
																		)}>
																			{signal.energy > 0.15 ? "HIGH" : "LOW"}
																		</span>
																	</div>
																	<div className="flex justify-between items-center border-b border-neutral-50 pb-2">
																		<span className="text-neutral-400">Pitch Variation</span>
																		<span className="font-bold text-neutral-700">{signal.pitch.toFixed(0)} Hz</span>
																	</div>
																	<div className="flex justify-between items-center border-b border-neutral-50 pb-2">
																		<span className="text-neutral-400">Speaking Rate</span>
																		<span className={cn(
																			"font-bold px-2 py-0.5 rounded-full text-[10px]",
																			signal.speaking_rate > 150 ? "text-amber-700 bg-amber-50" :
																			signal.speaking_rate < 80 ? "text-red-700 bg-red-50" :
																			"text-emerald-700 bg-emerald-50"
																		)}>
																			{signal.speaking_rate > 150 ? "FAST" : signal.speaking_rate < 80 ? "SLOW" : "NORMAL"}
																		</span>
																	</div>
																	<div className="flex justify-between items-center">
																		<span className="text-neutral-400">Pause Frequency</span>
																		<span className={cn(
																			"font-bold px-2 py-0.5 rounded-full text-[10px]",
																			signal.pause_ratio > 0.3 ? "text-red-700 bg-red-50" : "text-emerald-700 bg-emerald-50"
																		)}>
																			{signal.pause_ratio > 0.3 ? "HIGH" : "NORMAL"}
																		</span>
																	</div>
																</div>
															</div>
														);
													})()
												) : (
													<div className="text-xs text-neutral-400 p-4 border border-dashed border-neutral-200 rounded-xl text-center">
														Awaiting vocal biomarker reading.
													</div>
												)}
											</div>

											{/* Attachments grid */}
											<div>
												<h3 className="text-xs font-bold tracking-widest uppercase text-neutral-400 mb-3">
													Uploaded Medical Records
												</h3>
												{(!selectedHistory.attachments || selectedHistory.attachments.length === 0) ? (
													<div className="text-xs text-neutral-400 p-4 border border-dashed border-neutral-200 rounded-xl text-center">
														No attachments uploaded.
													</div>
												) : (
													<div className="grid grid-cols-2 gap-3">
														{selectedHistory.attachments.map((file: any) => (
															<div
																key={file.id}
																onClick={() => setPreviewAttachmentId(file.id)}
																className="cursor-pointer border border-neutral-200 rounded-xl p-3 bg-white hover:border-neutral-400 transition-colors flex flex-col justify-between h-28"
															>
																<div>
																	<span className="bg-neutral-100 rounded text-[8px] font-bold text-neutral-500 uppercase px-1.5 py-0.5">
																		{file.type}
																	</span>
																	<p className="mt-2 text-xs font-semibold text-neutral-800 line-clamp-2 leading-tight">
																		{file.original_name}
																	</p>
																</div>
																<span className="text-[9px] font-mono text-neutral-400 mt-1 block">
																	{new Date(file.uploaded_at).toLocaleDateString()}
																</span>
															</div>
														))}
													</div>
												)}
											</div>

											{/* Prescribed Medicines */}
											<div className="border-t border-neutral-100 pt-5">
												<h3 className="text-xs font-bold tracking-widest uppercase text-neutral-400 mb-3">
													Prescribed Medicines
												</h3>
												{(flatPrescriptions.length === 0) ? (
													<div className="text-xs text-neutral-400 p-4 border border-dashed border-neutral-200 rounded-xl text-center">
														No medicines prescribed yet.
													</div>
												) : (
													<div className="space-y-3">
														{flatPrescriptions.map((presc: any) => (
															<div key={presc.id} className="border border-neutral-200 rounded-xl p-3 bg-white space-y-2">
																<div className="flex justify-between items-start">
																	<div className="min-w-0 flex-1 pr-2">
																		<span className="font-bold text-neutral-800 text-xs block truncate">{presc.medicine_name}</span>
																		{presc.generic_name && (
																			<span className="text-[10px] text-neutral-400 block truncate">{presc.generic_name}</span>
																		)}
																	</div>
																	<div className="flex items-center gap-1.5 shrink-0">
																		<button
																			onClick={() => handleTogglePrescriptionStatus(presc.id, presc.status)}
																			className={cn(
																				"text-[8px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border cursor-pointer hover:opacity-80 active:scale-95 transition-all select-none",
																				presc.status === "active" 
																					? "bg-emerald-50 text-emerald-700 border-emerald-100" 
																					: "bg-neutral-50 text-neutral-500 border-neutral-100"
																			)}
																			title="Click to toggle status"
																		>
																			{presc.status}
																		</button>
																		<button
																			onClick={() => {
																				setEditingPrescription(presc);
																				setEditDose(presc.dose || "");
																				setEditFrequency(presc.frequency || "Once daily");
																				setEditDuration(presc.duration || "5 days");
																				setEditInstruction(presc.timing_instruction || "After food");
																				setEditNotes(presc.notes || "");
																			}}
																			className="text-[8px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer active:scale-95 transition-all select-none"
																		>
																			Edit
																		</button>
																	</div>
																</div>
																<div className="text-[10px] text-neutral-600 bg-neutral-50 rounded-lg p-2 font-mono space-y-1">
																	<div>
																		<span className="text-neutral-400 font-sans">Dose:</span> {presc.dose}
																	</div>
																	<div>
																		<span className="text-neutral-400 font-sans">Freq:</span> {presc.frequency}
																	</div>
																	<div>
																		<span className="text-neutral-400 font-sans">Dur:</span> {presc.duration} ({presc.timing_instruction})
																	</div>
																	{presc.notes && (
																		<div className="border-t border-neutral-200/50 pt-1 mt-1 text-[9px] italic text-neutral-500 font-sans">
																			Note: {presc.notes}
																		</div>
																	)}
																</div>
																<div className="text-[9px] text-neutral-400 font-mono flex justify-between">
																	<span>Prescribed</span>
																	<span>{new Date(presc.created_at).toLocaleDateString()}</span>
																</div>
															</div>
														))}
													</div>
												)}
											</div>
										</div>
									</div>
								)}

								{activeTab === "prescribe" && (
									<div className="max-w-2xl bg-white border border-neutral-200/80 rounded-2xl p-6 shadow-sm">
										<h3 className="text-lg font-bold font-['Space_Grotesk'] mb-2">Create New Prescription</h3>
										<p className="text-xs text-neutral-500 mb-6">
											Search for a branded medicine to prescribe. VITALVOICE will display pricing information and compare it with the cheaper generic equivalents.
										</p>

										{prescSuccess && (
											<div className="mb-4 p-3 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-semibold">
												Prescription created successfully and updated in patient history.
											</div>
										)}

										<form onSubmit={handleAddPrescription} className="space-y-4">
											{/* Search medicine */}
											<div>
												<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
													Search Medicine Name
												</label>
												<div className="relative">
													<input
														type="text"
														value={medSearchQuery}
														onChange={(e) => {
															setMedSearchQuery(e.target.value);
															if (selectedMed && selectedMed.name !== e.target.value) {
																setSelectedMed(null);
															}
														}}
														className="w-full rounded-lg border border-neutral-200 pl-3.5 pr-12 py-2 text-sm focus:border-neutral-900 focus:outline-none bg-white"
														placeholder="Search by brand name or generic (e.g. Calpol, Dolo)..."
													/>
													{isSearchingMeds && (
														<div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex gap-1 items-center">
															<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_0ms]" />
															<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_200ms]" />
															<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_400ms]" />
														</div>
													)}
												</div>

												{/* Autocomplete list */}
												{medSearchResults.length > 0 && (
													<div className="border border-neutral-200/80 rounded-lg max-h-48 overflow-y-auto overflow-x-hidden mt-2 divide-y divide-neutral-50 bg-white">
														{medSearchResults.map((med) => (
															<div
																key={med.id}
																onClick={() => {
																	setSelectedMed(med);
																	setMedSearchResults([]);
																	setMedSearchQuery(med.name);
																}}
																className="p-3 text-xs hover:bg-neutral-50 cursor-pointer flex items-center justify-between gap-4"
															>
																<div className="flex-1 min-w-0 pr-2 text-left">
																	<span className="font-bold text-neutral-800 block truncate">{med.name}</span>
																	<span className="text-neutral-400 text-[10px] block truncate">
																		{med.generic_name} · {med.strength} · {med.form}
																	</span>
																</div>
																<span className="font-mono text-neutral-600 font-semibold shrink-0">
																	₹{med.estimated_price.toFixed(2)}
																</span>
															</div>
														))}
													</div>
												)}
											</div>

											{/* Price lookup and generic alternatives comparator */}
											{selectedMed && (
												<div className="p-4 bg-orange-50/15 border border-orange-200/50 rounded-xl text-xs space-y-3">
													<div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-2 font-semibold">
														<span className="text-neutral-500 shrink-0">Selected Brand:</span>
														<span className="text-neutral-900 break-words text-left sm:text-right">{selectedMed.name} (₹{selectedMed.estimated_price.toFixed(2)})</span>
													</div>
													{selectedMed.generic_equivalent ? (
														<button
															type="button"
															onClick={() => {
																setSelectedMed({
																	id: "generic-" + selectedMed.id,
																	name: selectedMed.generic_equivalent.name,
																	generic_name: selectedMed.generic_name,
																	strength: selectedMed.strength,
																	form: selectedMed.form,
																	brand_name: "Jan Aushadhi",
																	estimated_price: selectedMed.generic_equivalent.estimated_price,
																	generic_equivalent: null
																});
																setMedSearchQuery(selectedMed.generic_equivalent.name);
															}}
															className="w-full text-left flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-2 text-xs p-3 bg-emerald-50 hover:bg-emerald-100/80 text-emerald-800 rounded-lg border border-emerald-200/35 transition-colors cursor-pointer group"
														>
															<div className="min-w-0 flex-1">
																<div className="font-bold flex flex-wrap items-center gap-1.5 mb-1">
																	<span>Cheaper Generic Alternative:</span>
																	<span className="text-[8px] font-bold uppercase tracking-wider bg-emerald-600 text-white px-1.5 py-0.5 rounded group-hover:bg-emerald-700 transition-colors shrink-0">
																		Use Generic
																	</span>
																</div>
																<span className="text-neutral-500 block text-[11px] leading-tight break-words">
																	{selectedMed.generic_equivalent.name} ({selectedMed.generic_name})
																</span>
															</div>
															<div className="flex sm:flex-col items-baseline sm:items-end justify-between w-full sm:w-auto pt-1.5 sm:pt-0 border-t border-emerald-200/20 sm:border-0 shrink-0">
																<span className="text-[10px] text-emerald-600 sm:hidden font-medium">Alternative Price</span>
																<span className="font-mono font-bold text-sm">₹{selectedMed.generic_equivalent.estimated_price.toFixed(2)}</span>
															</div>
														</button>
													) : (
														<div className="text-[10px] text-neutral-400 font-medium">
															Jan Aushadhi generic alternative comparison not found. This is a generic drug or outside seeded list.
														</div>
													)}
												</div>
											)}

											<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
												<div>
													<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
														Strength & Form
													</label>
													<input
														type="text"
														readOnly
														value={selectedMed ? `${selectedMed.strength} ${selectedMed.form}` : ""}
														className="w-full rounded-lg border border-neutral-200 px-3.5 py-2 text-sm bg-neutral-50 focus:outline-none"
														placeholder="Strength and form auto-filled"
													/>
												</div>

												<div>
													<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
														Dosage
													</label>
													<input
														type="text"
														required
														value={dose}
														onChange={(e) => setDose(e.target.value)}
														className="w-full rounded-lg border border-neutral-200 px-3.5 py-2 text-sm focus:border-neutral-900 focus:outline-none"
														placeholder="e.g. 1 tablet, 5ml"
													/>
												</div>
											</div>

											<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
												<div>
													<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
														Frequency
													</label>
													<select
														value={frequency}
														onChange={(e) => setFrequency(e.target.value)}
														className="w-full rounded-lg border border-neutral-200 px-3.5 py-2 text-sm focus:border-neutral-900 focus:outline-none bg-white"
													>
														<option>Once daily</option>
														<option>Twice daily</option>
														<option>Three times daily</option>
														<option>Every 8 hours</option>
														<option>As needed (SOS)</option>
													</select>
												</div>

												<div>
													<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
														Duration
													</label>
													<select
														value={duration}
														onChange={(e) => setDuration(e.target.value)}
														className="w-full rounded-lg border border-neutral-200 px-3.5 py-2 text-sm focus:border-neutral-900 focus:outline-none bg-white"
													>
														<option>3 days</option>
														<option>5 days</option>
														<option>7 days</option>
														<option>10 days</option>
														<option>14 days</option>
														<option>Continuous</option>
													</select>
												</div>

												<div>
													<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
														Timing Instructions
													</label>
													<select
														value={instruction}
														onChange={(e) => setInstruction(e.target.value)}
														className="w-full rounded-lg border border-neutral-200 px-3.5 py-2 text-sm focus:border-neutral-900 focus:outline-none bg-white"
													>
														<option>After food</option>
														<option>Before food</option>
														<option>With food</option>
														<option>Empty stomach</option>
														<option>Before bedtime</option>
													</select>
												</div>
											</div>

											<div>
												<label className="block text-[10px] font-bold tracking-wider uppercase text-neutral-500 mb-1">
													Additional Instructions / Notes
												</label>
												<input
													type="text"
													value={notes}
													onChange={(e) => setNotes(e.target.value)}
													className="w-full rounded-lg border border-neutral-200 px-3.5 py-2 text-sm focus:border-neutral-900 focus:outline-none"
													placeholder="Optional notes or warning instructions..."
												/>
											</div>

											<button
												type="submit"
												disabled={!selectedMed}
												className="w-full rounded-lg bg-neutral-950 text-white py-2.5 text-[11px] font-bold uppercase tracking-widest hover:bg-neutral-800 disabled:bg-neutral-300 transition-colors"
											>
												Confirm and Save Prescription
											</button>
										</form>
									</div>
								)}

								{activeTab === "assistant" && (
									/* Conversational grounding Siri-like VITALVOICE AI Assistant */
									<div className="flex flex-col border border-neutral-200/80 rounded-2xl h-[500px] bg-white overflow-hidden shadow-sm">
										{/* Assistant Header */}
										<div className="bg-neutral-50 border-b border-neutral-100 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
											<div className="flex items-center gap-2">
												<span className="relative flex h-2 w-2 shrink-0">
													<span className="absolute inline-flex h-full w-full rounded-full bg-orange-500 opacity-60 tv-pulse-dot" />
													<span className="relative inline-flex h-2 w-2 rounded-full bg-orange-500" />
												</span>
												<span className="text-xs font-bold font-['Space_Grotesk'] text-neutral-700 leading-tight">
													{ASSISTANT_NAME} (Active Context: {selectedHistory.patient_name})
												</span>
											</div>
											<div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto justify-between sm:justify-end">
												<select
													value={assistantLanguage}
													onChange={(e) => setAssistantLanguage(e.target.value)}
													className="text-[10px] font-bold border border-neutral-200 rounded px-2 py-1 bg-white text-neutral-700 focus:outline-none shrink-0"
												>
													<option value="en">English (EN)</option>
													<option value="hi">Hindi (HI)</option>
													<option value="pa">Punjabi (PA)</option>
													<option value="bn">Bengali (BN)</option>
													<option value="te">Telugu (TE)</option>
													<option value="mr">Marathi (MR)</option>
													<option value="ta">Tamil (TA)</option>
													<option value="ur">Urdu (UR)</option>
													<option value="gu">Gujarati (GU)</option>
													<option value="kn">Kannada (KN)</option>
													<option value="or">Odia (OR)</option>
													<option value="ml">Malayalam (ML)</option>
													<option value="as">Assamese (AS)</option>
												</select>
												<span className="text-[8px] font-mono text-neutral-400 uppercase tracking-widest bg-neutral-100 px-1.5 py-1 rounded shrink-0">
													Grounded RAG Mode
												</span>
											</div>
										</div>

										{/* Chat List */}
										<div className="flex-1 p-4 overflow-y-auto space-y-3 text-xs">
											{assistantChat.map((msg, i) => (
												<div
													key={i}
													className={cn(
														"flex w-full",
														msg.role === "user" ? "justify-end" : "justify-start"
													)}
												>
													<div className="flex flex-col gap-1 max-w-[75%]">
														<span
															className={cn(
																"w-fit rounded-2xl px-3 py-1.5 leading-relaxed break-words text-[11px]",
																msg.role === "user"
																	? "bg-orange-500 text-white font-medium align-self-end ml-auto"
																	: "bg-neutral-100 text-neutral-800"
															)}
														>
															{msg.content}
														</span>
														{msg.role === "assistant" && msg.attachmentId && (
															<div className="mt-1.5 p-2 bg-white border border-neutral-200/60 rounded-xl shadow-sm flex flex-col gap-2 w-full max-w-[280px]">
																<div className="text-[10px] font-bold text-neutral-600 truncate flex items-center gap-1">
																	<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-orange-500 shrink-0">
																		<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
																		<path d="M14 2v4a2 2 0 0 0 2 2h4" />
																	</svg>
																	{msg.attachmentName || "Attached Image"}
																</div>
																{msg.attachmentName?.toLowerCase().endsWith(".pdf") ? (
																	<div 
																		className="flex flex-col items-center justify-center p-4 bg-neutral-50 rounded-lg border border-dashed border-neutral-200 cursor-pointer hover:bg-neutral-100 transition-colors"
																		onClick={() => setPreviewAttachmentId(msg.attachmentId || null)}
																	>
																		<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-red-500 mb-1">
																			<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
																			<polyline points="14 2 14 8 20 8" />
																			<line x1="16" y1="13" x2="8" y2="13" />
																			<line x1="16" y1="17" x2="8" y2="17" />
																			<polyline points="10 9 9 9 8 9" />
																		</svg>
																		<span className="text-[10px] text-neutral-500 font-medium truncate max-w-full">
																			PDF Document
																		</span>
																	</div>
																) : (
																	<img
																		src={`${BACKEND_HTTP}/api/attachments/${msg.attachmentId}?token=${token}`}
																		alt={msg.attachmentName || "Attachment"}
																		className="rounded-lg max-h-[160px] object-cover border border-neutral-100 cursor-pointer hover:opacity-90 transition-opacity"
																		onClick={() => setPreviewAttachmentId(msg.attachmentId || null)}
																		onError={(e) => {
																			(e.target as HTMLElement).style.display = 'none';
																		}}
																	/>
																)}
																<button
																	type="button"
																	onClick={() => setPreviewAttachmentId(msg.attachmentId || null)}
																	className="text-[9px] font-bold text-orange-600 hover:text-orange-700 uppercase tracking-wider text-left"
																>
																	View Full Document
																</button>
															</div>
														)}
													</div>
												</div>
											))}
										</div>

										{/* Chat Inputs */}
										<form onSubmit={handleAssistantSubmit} className="border-t border-neutral-100 p-3 flex items-center gap-2 bg-neutral-50/50">
											{assistantStatus === "listening" ? (
												<div className="flex-1 flex items-center justify-between bg-orange-50/20 border border-orange-200/50 rounded-lg px-3.5 py-2 h-[34px] overflow-hidden">
													<span className="text-[10px] font-bold text-orange-600 uppercase tracking-wider flex items-center gap-1.5 shrink-0 animate-pulse">
														<span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
														Listening
													</span>
													{/* Real-time pitch waveform driven by Web Audio API analyser */}
													<div className="flex-1 flex items-end justify-center gap-[1.5px] h-full py-0.5 ml-6 overflow-hidden">
														{pitchBars.map((pct, idx) => (
															<div
																key={idx}
																className="w-[2px] rounded-full bg-orange-500 transition-all duration-75"
																style={{
																	height: `${pct}%`,
																	opacity: 0.5 + pct / 200,
																}}
															/>
														))}
													</div>
												</div>
											) : assistantStatus === "transcribing" ? (
												<div className="flex-1 flex items-center bg-neutral-100/50 border border-neutral-200/40 rounded-lg px-3.5 py-2 h-[34px] overflow-hidden">
													<div className="text-[10px] font-mono text-neutral-500 uppercase tracking-wider flex items-center gap-1.5">
														Transcribing voice query
														<span className="flex gap-0.5 items-center pl-0.5">
															<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_0ms]" />
															<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_200ms]" />
															<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_400ms]" />
														</span>
													</div>
												</div>
											) : assistantStatus === "querying" ? (
												<div className="flex-1 flex items-center bg-neutral-100/50 border border-neutral-200/40 rounded-lg px-3.5 py-2 h-[34px] overflow-hidden">
													<div className="text-[10px] font-mono text-neutral-500 uppercase tracking-wider flex items-center gap-1.5">
														Searching history & generating answer
														<span className="flex gap-0.5 items-center pl-0.5">
															<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_0ms]" />
															<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_200ms]" />
															<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_400ms]" />
														</span>
													</div>
												</div>
											) : (
												<input
													type="text"
													value={assistantQuery}
													onChange={(e) => setAssistantQuery(e.target.value)}
													placeholder={`Ask ${ASSISTANT_NAME} (e.g. "What happened with the fever?", "Show me chest X-ray")...`}
													className="flex-1 rounded-lg border border-neutral-200 px-3.5 py-2 text-xs bg-white focus:outline-none min-w-0"
												/>
											)}

											<button
												type="button"
												onClick={isRecording ? stopRecording : startRecording}
												disabled={assistantStatus === "transcribing" || assistantStatus === "querying"}
												className={cn(
													"p-2 rounded-lg transition-colors shrink-0",
													isRecording ? "bg-red-500 hover:bg-red-600 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200",
													(assistantStatus === "transcribing" || assistantStatus === "querying") && "opacity-50 cursor-not-allowed"
												)}
												title="Record spoken query"
											>
												<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
													{isRecording ? (
														<rect x="6" y="6" width="12" height="12" rx="2" />
													) : (
														<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z M19 10v2a7 7 0 0 1-14 0v-2 M12 19v4 M8 23h8" />
													)}
												</svg>
											</button>

											<button
												type="submit"
												className="rounded-lg bg-neutral-950 text-white px-4 py-2 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-800 disabled:bg-neutral-300 shrink-0"
												disabled={isRecording || assistantStatus === "transcribing" || assistantStatus === "querying" || !assistantQuery.trim()}
											>
												Send
											</button>
										</form>
									</div>
								)}
							</div>
						</div>
					) : null}
				</main>
			</div>

			{/* Full Attachment Preview Modal */}
			{previewAttachmentId && selectedHistory && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
					<div className="relative max-w-4xl w-full bg-white rounded-xl overflow-hidden flex flex-col max-h-[90vh]">
						<div className="p-4 border-b border-neutral-100 flex items-center justify-between">
							<span className="font-bold font-['Space_Grotesk'] text-sm">
								{selectedHistory.attachments.find((a: any) => a.id === previewAttachmentId)?.original_name || "Attachment Viewer"}
							</span>
							<button
								onClick={() => setPreviewAttachmentId(null)}
								className="text-neutral-500 hover:text-neutral-900 font-bold text-xs"
							>
								Close
							</button>
						</div>
						<div className="flex-1 overflow-auto bg-neutral-100 flex items-center justify-center p-4 min-h-[300px]">
							{isPdf ? (
								<iframe
									src={`${BACKEND_HTTP}/api/attachments/${previewAttachmentId}?token=${token}`}
									className="w-full h-[70vh] border-0 rounded shadow bg-white"
									title="PDF medical record preview"
								/>
							) : (
								<>
									<img
										src={`${BACKEND_HTTP}/api/attachments/${previewAttachmentId}?token=${token}`}
										alt="Medical record preview"
										className="max-w-full max-h-[70vh] object-contain shadow"
										onError={(e) => {
											// Fallback display if not image
											(e.target as HTMLElement).style.display = "none";
											const label = document.getElementById("att-preview-fail");
											if (label) label.style.display = "block";
										}}
									/>
									<div id="att-preview-fail" style={{ display: "none" }} className="text-center p-8 text-neutral-400">
										<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto mb-2">
											<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
											<polyline points="14 2 14 8 20 8" />
											<line x1="16" y1="13" x2="8" y2="13" />
											<line x1="16" y1="17" x2="8" y2="17" />
											<polyline points="10 9 9 9 8 9" />
										</svg>
										<span className="text-xs font-semibold block text-neutral-500">Document File Preview Unloadable</span>
										<a
											href={`${BACKEND_HTTP}/api/attachments/${previewAttachmentId}?token=${token}`}
											target="_blank"
											rel="noreferrer"
											className="text-xs font-bold text-orange-500 hover:underline mt-2 inline-block"
										>
											Download File Instead
										</a>
									</div>
								</>
							)}
						</div>
					</div>
				</div>
			)}

			{/* Edit Medicine Modal */}
			{editingPrescription && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-sm p-4">
					<div className="relative max-w-md w-full bg-white rounded-2xl shadow-xl border border-neutral-100 overflow-hidden flex flex-col">
						<div className="p-4 border-b border-neutral-100 flex items-center justify-between bg-neutral-50/50">
							<div>
								<span className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest block">Edit Medication</span>
								<h4 className="font-bold font-['Space_Grotesk'] text-sm text-neutral-800">{editingPrescription.medicine_name}</h4>
							</div>
							<button
								onClick={() => setEditingPrescription(null)}
								className="text-neutral-400 hover:text-neutral-900 font-bold text-xs cursor-pointer select-none"
							>
								Cancel
							</button>
						</div>
						<form onSubmit={handleUpdatePrescription} className="p-5 space-y-4">
							<div>
								<label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block mb-1">Dose</label>
								<input
									type="text"
									value={editDose}
									onChange={(e) => setEditDose(e.target.value)}
									placeholder="e.g. 1 tablet, 5ml"
									className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs focus:border-neutral-900 focus:outline-none"
									required
								/>
							</div>

							<div className="grid grid-cols-2 gap-3">
								<div>
									<label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block mb-1">Frequency</label>
									<select
										value={editFrequency}
										onChange={(e) => setEditFrequency(e.target.value)}
										className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs focus:border-neutral-900 focus:outline-none bg-white font-semibold text-neutral-700"
									>
										<option value="Once daily">Once daily</option>
										<option value="Twice daily">Twice daily</option>
										<option value="Thrice daily">Thrice daily</option>
										<option value="Four times daily">Four times daily</option>
										<option value="As needed (PRN)">As needed (PRN)</option>
									</select>
								</div>
								<div>
									<label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block mb-1">Duration</label>
									<select
										value={editDuration}
										onChange={(e) => setEditDuration(e.target.value)}
										className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs focus:border-neutral-900 focus:outline-none bg-white font-semibold text-neutral-700"
									>
										<option value="3 days">3 days</option>
										<option value="5 days">5 days</option>
										<option value="7 days">7 days</option>
										<option value="10 days">10 days</option>
										<option value="14 days">14 days</option>
										<option value="1 month">1 month</option>
									</select>
								</div>
							</div>

							<div>
								<label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block mb-1">Timing Instruction</label>
								<select
									value={editInstruction}
									onChange={(e) => setEditInstruction(e.target.value)}
									className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs focus:border-neutral-900 focus:outline-none bg-white font-semibold text-neutral-700"
								>
									<option value="After food">After food</option>
									<option value="Before food">Before food</option>
									<option value="With food">With food</option>
									<option value="Empty stomach">Empty stomach</option>
								</select>
							</div>

							<div>
								<label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block mb-1">Notes / Instructions</label>
								<textarea
									value={editNotes}
									onChange={(e) => setEditNotes(e.target.value)}
									placeholder="Optional instructions..."
									rows={2}
									className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs focus:border-neutral-900 focus:outline-none resize-none"
								/>
							</div>

							<div className="pt-2 flex justify-end gap-2">
								<button
									type="button"
									onClick={() => setEditingPrescription(null)}
									className="rounded-lg border border-neutral-200 hover:bg-neutral-50 px-4 py-2 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer select-none"
								>
									Cancel
								</button>
								<button
									type="submit"
									className="rounded-lg bg-neutral-950 text-white hover:bg-neutral-800 px-4 py-2 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer select-none"
								>
									Save Changes
								</button>
							</div>
						</form>
					</div>
				</div>
			)}
		</div>
	);
}
