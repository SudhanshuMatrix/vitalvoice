"use client";

import React, { useEffect, useState, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { DotPattern } from "@/components/ui/dot-pattern";
import { cn } from "@/lib/utils";
import { BACKEND_HTTP } from "@/lib/types";
import MedicineDeliveryModal from "@/components/MedicineDeliveryModal";

const ASSISTANT_NAME = process.env.NEXT_PUBLIC_AI_ASSISTANT_NAME || "VITALVOICE Assistant";

const TRANSLATIONS = {
	en: {
		welcome: "Welcome to VITALVOICE Checkup",
		instructions: "Please select your preferred language and click the microphone to speak with the AI assistant.",
		start: "Start Interview",
		listening: "Listening... speak now",
		tapToSpeak: "Tap microphone to speak your answer",
		stopSpeaking: "Tap to stop recording",
		submit: "Send text instead",
		processing: "VITALVOICE is processing your answer...",
		uploadHeader: "Upload Medical Records (Optional)",
		uploadDesc: "You can upload X-rays, scan copies, prescriptions, or medicine packaging photos.",
		selectFile: "Take Photo or Select File",
		uploadProgress: "Uploading file...",
		success: "Uploaded successfully!",
		consentHeader: "Access Request",
		consentDesc: "wants to view your checkup history, timeline, and uploaded documents to assist with your consult.",
		accept: "Grant Access",
		decline: "Decline",
		finish: "Finish Checkup",
		saved: "Pre-screening saved! The doctor can view your history once access is granted.",
		offlineStatus: "Offline - Answers will be queued and synced when connection returns.",
		onlineStatus: "Connection Active",
	},
	hi: {
		welcome: "ट्रूवॉइस चेकअप में आपका स्वागत है",
		instructions: "कृपया अपनी पसंदीदा भाषा चुनें और एआई सहायक से बात करने के लिए माइक्रोफ़ोन पर क्लिक करें।",
		start: "साक्षात्कार शुरू करें",
		listening: "सुन रहा हूँ... अब बोलें",
		tapToSpeak: "अपना उत्तर बोलने के लिए माइक्रोफ़ोन दबाएं",
		stopSpeaking: "रिकॉर्डिंग रोकने के लिए दबाएं",
		submit: "टेक्स्ट भेजें",
		processing: "ट्रूवॉइस आपके उत्तर को प्रोसेस कर रहा है...",
		uploadHeader: "मेडिकल रिकॉर्ड अपलोड करें (वैकल्पिक)",
		uploadDesc: "आप एक्स-रे, स्कैन कॉपी, पर्चे या दवा के पैकेट की तस्वीरें अपलोड कर सकते हैं।",
		selectFile: "फ़ोटो लें या फ़ाइल चुनें",
		uploadProgress: "फ़ाइल अपलोड हो रही है...",
		success: "सफलतापूर्वक अपलोड किया गया!",
		consentHeader: "पहुंच का अनुरोध",
		consentDesc: "आपके परामर्श में सहायता के लिए आपके चेकअप इतिहास, समयरेखा और अपलोड किए गए दस्तावेजों को देखना चाहते हैं।",
		accept: "पहुंच प्रदान करें",
		decline: "अस्वीकार करें",
		finish: "चेकअप समाप्त करें",
		saved: "प्री-स्क्रीनिंग सहेजी गई! पहुंच प्रदान करने के बाद डॉक्टर आपका इतिहास देख सकते हैं।",
		offlineStatus: "ऑफ़लाइन - कनेक्शन वापस आने पर उत्तर सिंक हो जाएंगे।",
		onlineStatus: "कनेक्शन सक्रिय",
	},
	pa: {
		welcome: "ਟਰੂਵਾਇਸ ਚੈੱਕਅਪ ਵਿੱਚ ਤੁਹਾਡਾ ਸੁਆਗਤ ਹੈ",
		instructions: "ਕਿਰਪਾ ਕਰਕੇ ਆਪਣੀ ਪਸੰਦੀਦਾ ਭਾਸ਼ਾ ਚੁਣੋ ਅਤੇ ਏਆਈ ਸਹਾਇਕ ਨਾਲ ਗੱਲ ਕਰਨ ਲਈ ਮਾਈਕ੍ਰੋਫੋਨ 'ਤੇ ਕਲਿੱਕ ਕਰੋ।",
		start: "ਇੰਟਰਵਿਊ ਸ਼ੁਰੂ ਕਰੋ",
		listening: "ਸੁਣ ਰਿਹਾ ਹੈ... ਹੁਣ ਬੋਲੋ",
		tapToSpeak: "ਆਪਣਾ ਉੱਤਰ ਬੋਲਣ ਲਈ ਮਾਈਕ੍ਰੋਫੋਨ ਦਬਾਓ",
		stopSpeaking: "ਰਿਕਾਰਡਿੰਗ ਰੋਕਣ ਲਈ ਦਬਾਓ",
		submit: "ਟੈਕਸਟ ਭੇਜੋ",
		processing: "ਟਰੂਵਾਇਸ ਤੁਹਾਡੇ ਉੱਤਰ ਦੀ ਪ੍ਰਕਿਰਿਆ ਕਰ ਰਿਹਾ ਹੈ...",
		uploadHeader: "ਮੈਡੀਕਲ ਰਿਕਾਰਡ ਅਪਲੋਡ ਕਰੋ (ਵੈਕਲਪਿਕ)",
		uploadDesc: "ਤੁਸੀਂ ਐਕਸ-ਰੇ, ਸਕੈਨ ਕਾਪੀਆਂ, ਪਰਚੀਆਂ ਜਾਂ ਦਵਾਈਆਂ ਦੇ ਡੱਬਿਆਂ ਦੀਆਂ ਤਸਵੀਰਾਂ ਅਪਲੋਡ ਕਰ ਸਕਦੇ ਹੋ।",
		selectFile: "ਫੋਟੋ ਖਿੱਚੋ ਜਾਂ ਫਾਈਲ ਚੁਣੋ",
		uploadProgress: "ਫਾਈਲ ਅਪਲੋਡ ਹੋ ਰਹੀ ਹੈ...",
		success: "ਸਫਲਤਾਪੂਰਵਕ ਅਪਲੋਡ ਹੋ ਗਿਆ!",
		consentHeader: "ਪਹੁੰਚ ਦੀ ਬੇਨਤੀ",
		consentDesc: "ਤੁਹਾਡੀ ਸਲਾਹ ਵਿੱਚ ਸਹਾਇਤਾ ਲਈ ਤੁਹਾਡੀ ਚੈੱਕਅਪ ਹਿਸਟਰੀ, ਟਾਈਮਲਾਈਨ ਅਤੇ ਅਪਲੋਡ ਕੀਤੇ ਦਸਤਾਵੇਜ਼ਾਂ ਨੂੰ ਵੇਖਣਾ ਚਾਹੁੰਦੇ ਹਨ।",
		accept: "ਮਨਜ਼ੂਰੀ ਦਿਓ",
		decline: "ਅਸਵੀਕਾਰ ਕਰੋ",
		finish: "ਚੈੱਕਅਪ ਪੂਰਾ ਕਰੋ",
		saved: "ਪ੍ਰੀ-ਸਕ੍ਰੀਨਿੰਗ ਸੁਰੱਖਿਅਤ ਕੀਤੀ ਗਈ! ਪਹੁੰਚ ਮਿਲਣ ਤੋਂ ਬਾਅਦ ਡਾਕਟਰ ਤੁਹਾਡੀ ਹਿਸਟਰੀ ਦੇਖ ਸਕਦੇ ਹਨ।",
		offlineStatus: "ਔਫਲਾਈਨ - ਕੁਨੈਕਸ਼ਨ ਵਾਪਸ ਆਉਣ 'ਤੇ ਉੱਤਰ ਸਿੰਕ ਹੋ ਜਾਣਗੇ।",
		onlineStatus: "ਕੁਨੈਕਸ਼ਨ ਸਰਗਰਮ",
	},
};

const INITIAL_GREETINGS: Record<string, string> = {
	en: "Hello, I am your pre-screening assistant. What symptoms are you experiencing today?",
	hi: "नमस्ते, मैं आपका प्री-स्क्रीनिंग सहायक हूँ। आज आपको क्या लक्षण महसूस हो रहे हैं?",
	pa: "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ, ਮੈਂ ਤੁਹਾਡਾ ਪ੍ਰੀ-ਸਕ੍ਰੀਨਿੰਗ ਸਹਾਇਕ ਹਾਂ। ਅੱਜ ਤੁਹਾਨੂੰ ਕੀ ਲੱਛਣ ਮਹਿਸੂਸ ਹੋ ਰਹੇ ਹਨ?",
	bn: "নমস্কার, আমি আপনার প্রি-স্ক্রিনিং সহকারী। আজ আপনার কী কী লক্ষণ দেখা দিচ্ছে?",
	te: "నమస్కారం, నేను మీ ప్రీ-స్క్రీనింగ్ అసిస్టెంట్‌ని. ఈరోజు మీకు ఎలాంటి లక్షణాలు కనిపిస్తున్నాయి?",
	mr: "नमस्कार, मी तुमचा प्री-स्क्रीनिंग सहाय्यक आहे. आज तुम्हाला कोणती लक्षणे जाणवत आहेत?",
	ta: "வணக்கம், நான் உங்கள் முன் பரிσοதனை உதவியாளர். இன்று உங்களுக்கு என்ன அறிகுறிகள் உள்ளன?",
	ur: "سلام، میں آپ کا پری اسکریننگ اسسٹنٹ ہوں۔ آج آپ کو کیا علامات محسوس ہو رہی ہیں؟",
	gu: "નમસ્તે, હું તમારો પ્રੀ-સ્ક્રીનિંગ આસિસ્ટન્ટ છું. આજે તમને કયા લક્ષણો દેખાઈ રહ્યા છે?",
	kn: "ನಮಸ್ಕಾರ, ನಾನು ನಿಮ್ಮ ಪ್ರಿ-ಸ್ಕ್ರೀನಿಂಗ್ ಅಸಿಸ್ಟೆಂಟ್. ಇಂದು ನಿಮಗೆ ಯಾವ ರೋಗಲಕ್ಷಣಗಳು ಕಾಣಿಸಿಕೊಳ್ಳುತ್ತಿವೆ?",
	or: "ନମସ୍କାର, ମୁଁ ଆପଣଙ୍କର ପ୍ରି-ସ୍କ୍ରିନିଂ ସହାୟକ। ଆଜି ଆପଣଙ୍କୁ କଣ ସବੁ ଲକ୍ଷଣ ଅନୁଭବ ହେଉଛି?",
	ml: "നമസ്കാരം, ഞാൻ നിങ്ങളുടെ പ്രീ-സ്ക്രീനിംഗ് അസിസ്റ്റന്റ് ആണ്. ഇന്ന് നിങ്ങൾക്ക് എന്തൊക്കെ ലക്ഷണങ്ങളാണ് ഉള്ളത്?",
	as: "নমস্কাৰ, মই আপোনাৰ প্ৰি-স্ক্ৰীনিং সহকাৰী। আজি আপোনাৰ কি কি লক্ষণ দেখা দিছে?"
};

const HealthProfileCard = ({
	historyDetails,
	isEditing,
	setIsEditing,
	nameInput,
	setNameInput,
	aadhaarInput,
	setAadhaarInput,
	onSave,
	saving,
	saveSuccess
}: {
	historyDetails: any;
	isEditing: boolean;
	setIsEditing: (val: boolean) => void;
	nameInput: string;
	setNameInput: (val: string) => void;
	aadhaarInput: string;
	setAadhaarInput: (val: string) => void;
	onSave: (e: React.FormEvent) => void;
	saving: boolean;
	saveSuccess: boolean;
}) => (
	<div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm text-left">
		<div className="flex justify-between items-center mb-4">
			<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 font-['Space_Grotesk']">
				Patient Health Profile
			</h3>
			{!isEditing && (
				<button
					onClick={() => setIsEditing(true)}
					className="text-[10px] font-bold text-orange-500 hover:text-orange-600 transition-colors uppercase tracking-wider"
				>
					Edit Profile
				</button>
			)}
		</div>
		{isEditing ? (
			<form onSubmit={onSave} className="space-y-3">
				<div>
					<label className="block text-[9px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
						Full Name
					</label>
					<input
						type="text"
						required
						value={nameInput}
						onChange={(e) => setNameInput(e.target.value)}
						placeholder="e.g. Rajesh Kumar"
						className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-xs bg-white focus:border-neutral-900 focus:outline-none text-neutral-900"
					/>
				</div>
				<div>
					<label className="block text-[9px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
						Aadhaar ID
					</label>
					<input
						type="text"
						value={aadhaarInput}
						onChange={(e) => setAadhaarInput(e.target.value.replace(/\D/g, "").slice(0, 12))}
						placeholder="12-digit number"
						className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-xs bg-white focus:border-neutral-900 focus:outline-none text-neutral-900"
					/>
				</div>
				{saveSuccess && (
					<div className="text-[9px] text-emerald-600 font-bold font-mono">
						Saved successfully!
					</div>
				)}
				<div className="flex gap-2 pt-1">
					<button
						type="submit"
						disabled={saving || !nameInput.trim()}
						className="rounded-lg bg-neutral-950 text-white px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider hover:bg-neutral-800 disabled:bg-neutral-300"
					>
						{saving ? "Saving..." : "Save"}
					</button>
					<button
						type="button"
						onClick={() => setIsEditing(false)}
						className="rounded-lg border border-neutral-200 bg-white text-neutral-600 px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider hover:bg-neutral-50"
					>
						Cancel
					</button>
				</div>
			</form>
		) : (
			<div className="space-y-3">
				<div>
					<div className="text-[10px] text-neutral-400 uppercase font-bold tracking-wider">Patient Name</div>
					<div className="text-base font-bold text-neutral-900 mt-0.5">{historyDetails.patient_name || "Patient"}</div>
				</div>
				{historyDetails.aadhaar_id && (
					<div className="border-t border-neutral-100 pt-2">
						<div className="text-[10px] text-neutral-400 uppercase font-bold tracking-wider">Aadhaar ID</div>
						<div className="text-xs font-mono text-neutral-900 mt-0.5">xxxx-xxxx-{historyDetails.aadhaar_id.slice(-4)}</div>
					</div>
				)}
				<div className="flex justify-between items-center border-t border-neutral-100 pt-2">
					<span className="text-xs text-neutral-500 font-medium">Status</span>
					<span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100">
						Authorized
					</span>
				</div>
				<div className="flex justify-between items-center border-t border-neutral-100 pt-2">
					<span className="text-xs text-neutral-500 font-medium">Topic</span>
					<span className="text-[10px] font-bold text-neutral-700">
						{historyDetails.condition_category || "Checking Symptoms"}
					</span>
				</div>
				<div className="flex justify-between items-center border-t border-neutral-100 pt-2">
					<span className="text-xs text-neutral-500 font-medium">Updated</span>
					<span className="text-[10px] text-neutral-400 font-mono">
						{new Date(historyDetails.last_update).toLocaleString("en-US", {
							month: "numeric",
							day: "numeric",
							year: "numeric",
							hour: "numeric",
							minute: "2-digit",
							hour12: true,
						})}
					</span>
				</div>
			</div>
		)}
	</div>
);

const VoiceSignalsCard = ({ signal }: { signal: any }) => (
	<div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm space-y-4 text-left">
		<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 font-['Space_Grotesk']">
			Vocal Signals Observations
		</h3>
		<div className="grid grid-cols-3 gap-2 text-center">
			<div className={cn(
				"p-2 border rounded-lg",
				signal.arousal > 0.6 ? "bg-red-50/60 border-red-200 text-red-700" :
				signal.arousal < 0.4 ? "bg-emerald-50/60 border-emerald-200 text-emerald-700" :
				"bg-amber-50/60 border-amber-200 text-amber-700"
			)}>
				<div className="text-[8px] font-mono uppercase opacity-70">Arousal</div>
				<div className="text-[10px] font-black mt-0.5">
					{signal.arousal > 0.6 ? "HIGH" : signal.arousal < 0.4 ? "LOW" : "MEDIUM"}
				</div>
			</div>
			<div className={cn(
				"p-2 border rounded-lg",
				signal.valence < 0.4 ? "bg-red-50/60 border-red-200 text-red-700" :
				signal.valence > 0.6 ? "bg-emerald-50/60 border-emerald-200 text-emerald-700" :
				"bg-amber-50/60 border-amber-200 text-amber-700"
			)}>
				<div className="text-[8px] font-mono uppercase opacity-70">Valence</div>
				<div className="text-[10px] font-black mt-0.5">
					{signal.valence > 0.6 ? "HIGH" : signal.valence < 0.4 ? "LOW" : "MEDIUM"}
				</div>
			</div>
			<div className={cn(
				"p-2 border rounded-lg",
				signal.dominance < 0.4 ? "bg-red-50/60 border-red-200 text-red-700" :
				signal.dominance > 0.6 ? "bg-emerald-50/60 border-emerald-200 text-emerald-700" :
				"bg-amber-50/60 border-amber-200 text-amber-700"
			)}>
				<div className="text-[8px] font-mono uppercase opacity-70">Dominance</div>
				<div className="text-[10px] font-black mt-0.5">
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

export default function PatientPreScreening() {
	const params = useParams();
	const router = useRouter();
	const token = params.token as string;

	const [doctorID, setDoctorID] = useState<string | null>(null);
	const [doctorName, setDoctorName] = useState<string | null>(null);
	const [language, setLanguage] = useState<string>("en");
	const [error, setError] = useState<string | null>(null);
	const [resolvingToken, setResolvingToken] = useState(true);
	
	// Interview state
	const [started, setStarted] = useState(false);
	const [historyId, setHistoryId] = useState<string | null>(null);
	const [patientToken, setPatientToken] = useState<string | null>(null);
	const [isExistingHistory, setIsExistingHistory] = useState(false);
	
	const [aiQuestion, setAiQuestion] = useState("");
	const [patientAnswerText, setPatientAnswerText] = useState("");
	const [chatHistory, setChatHistory] = useState<Array<{ role: "user" | "assistant"; content: string }>>([]);
	
	const [isProcessing, setIsProcessing] = useState(false);
	const [isRecording, setIsRecording] = useState(false);
	
	// Offline handling
	const [isOnline, setIsOnline] = useState(true);
	
	// Upload state (for permanent document attachments)
	const [uploading, setUploading] = useState(false);
	const [uploadSuccess, setUploadSuccess] = useState(false);
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [uploadTitle, setUploadTitle] = useState("");
	const [uploadType, setUploadType] = useState("x-ray"); // default to x-ray

	// Medicine delivery modal state
	const [showDeliveryModal, setShowDeliveryModal] = useState(false);
	const [patientOrders, setPatientOrders] = useState<any[]>([]);
	const [selectedShopModal, setSelectedShopModal] = useState<any | null>(null);

	// Inline interview image state — used for AI visual analysis during the interview (not stored as attachment)
	const [interviewImage, setInterviewImage] = useState<File | null>(null);
	const [interviewImagePreview, setInterviewImagePreview] = useState<string | null>(null);
	const [imageUploadRequested, setImageUploadRequested] = useState(false);
	const interviewImageInputRef = useRef<HTMLInputElement>(null);
	
	// Consent request state
	const [accessRequests, setAccessRequests] = useState<any[]>([]);

	const [patientNameInput, setPatientNameInput] = useState("");
	const [aadhaarInput, setAadhaarInput] = useState("");
	const [savingProfile, setSavingProfile] = useState(false);
	const [profileSaveSuccess, setProfileSaveSuccess] = useState(false);
	const [isEditingProfile, setIsEditingProfile] = useState(false);

	// Video call join state
	const [joinRoomCode, setJoinRoomCode] = useState("");
	const [activeTab, setActiveTab] = useState<"interview" | "dashboard">("interview");
	const [incomingCallRoomId, setIncomingCallRoomId] = useState<string | null>(null);
	const [declinedCallRoomId, setDeclinedCallRoomId] = useState<string | null>(null);
	// Ambulance call & GPS location state
	const [showAmbulanceModal, setShowAmbulanceModal] = useState(false);
	const [ambulanceLocation, setAmbulanceLocation] = useState("");
	const [ambulanceContact, setAmbulanceContact] = useState("");
	const [ambulanceCalling, setAmbulanceCalling] = useState(false);
	const [ambulanceDispatched, setAmbulanceDispatched] = useState(false);
	const [fetchingLocation, setFetchingLocation] = useState(false);

	const handleFetchCurrentLocation = () => {
		if (typeof window === "undefined" || !("geolocation" in navigator)) {
			showToast("GPS Unavailable", "Browser does not support geolocation.");
			return;
		}
		setFetchingLocation(true);
		navigator.geolocation.getCurrentPosition(
			async (position) => {
				const lat = position.coords.latitude;
				const lng = position.coords.longitude;
				try {
					const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
					if (res.ok) {
						const data = await res.json();
						if (data && data.display_name) {
							setAmbulanceLocation(data.display_name);
							showToast("GPS Location Detected", "Current address auto-filled from GPS.");
							setFetchingLocation(false);
							return;
						}
					}
				} catch (err) {
					console.error("Reverse geocoding error:", err);
				}
				setAmbulanceLocation(`Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)}`);
				showToast("GPS Coordinates Detected", `Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}`);
				setFetchingLocation(false);
			},
			(error) => {
				console.error("Geolocation error:", error);
				showToast("GPS Error", error.message || "Failed to detect current location.");
				setFetchingLocation(false);
			},
			{ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
		);
	};

	const handleUpdateTriageLevel = async (triageLevel: string) => {
		let currentHId = historyId;
		if (!currentHId) {
			showToast("Triage Status", "Please complete checkup setup first.");
			return;
		}
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/histories/${currentHId}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ triage_level: triageLevel }),
			});
			if (res.ok) {
				setHistoryDetails((prev: any) => ({ ...prev, triage_level: triageLevel }));
				showToast("Triage Status Updated", `Condition status set to ${triageLevel}`);
			} else {
				showToast("Update Failed", "Could not update triage status.");
			}
		} catch (err) {
			console.error("Error updating triage level:", err);
			showToast("Network Error", "Failed to reach server.");
		}
	};

	const handleConfirmAmbulanceCall = async (e?: React.FormEvent) => {
		if (e) e.preventDefault();
		let currentHId = historyId;
		let currentPToken = patientToken;

		if (!currentHId) {
			try {
				const createRes = await fetch(`${BACKEND_HTTP}/api/histories`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						doctor_id: doctorID || "",
						condition_category: "Emergency Ambulance Request",
						patient_name: patientNameInput.trim() || ("Patient " + new Date().toLocaleDateString()),
						aadhaar_id: aadhaarInput.trim() || "",
					}),
				});
				if (createRes.ok) {
					const hData = await createRes.json();
					currentHId = hData.history_id;
					currentPToken = hData.patient_token;
					setHistoryId(hData.history_id);
					setPatientToken(hData.patient_token);
				}
			} catch (err) {
				console.error("Failed to auto-create history for emergency:", err);
			}
		}

		if (!currentHId) {
			showToast("Emergency Dispatch Error", "Please call emergency services directly: 108 / 112");
			return;
		}

		setAmbulanceCalling(true);
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/histories/${currentHId}/ambulance`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					location: ambulanceLocation.trim() || "Requested from Patient Dashboard",
					contact_number: ambulanceContact.trim(),
					patient_name: patientNameInput.trim() || historyDetails?.patient_name || "Patient",
					patient_token: currentPToken
				})
			});
			if (res.ok) {
				setAmbulanceDispatched(true);
				setShowAmbulanceModal(false);
				showToast("🚨 Ambulance Dispatched", "Emergency alert sent to doctor dashboard & response network.");
				if (currentHId && currentPToken) {
					fetchPatientHistoryDetails(currentHId, currentPToken);
				}
			} else {
				throw new Error("Failed to dispatch ambulance call");
			}
		} catch (err: any) {
			console.error("Ambulance call error:", err);
			showToast("Emergency Dispatch Error", "Could not dispatch online. Please call emergency services directly: 108");
		} finally {
			setAmbulanceCalling(false);
		}
	};

	// Toast notifications
	const [toastError, setToastError] = useState<{ title: string; detail?: string } | null>(null);
	const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const showToast = (title: string, detail?: string) => {
		setToastError({ title, detail });
		if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
		toastTimerRef.current = setTimeout(() => setToastError(null), 6000);
	};

	const mediaRecorderRef = useRef<MediaRecorder | null>(null);
	const audioChunksRef = useRef<Blob[]>([]);
	const isProcessingRef = useRef(false);

	const t = TRANSLATIONS[language as keyof typeof TRANSLATIONS] || TRANSLATIONS["en"];

	// Network connection monitoring
	useEffect(() => {
		setIsOnline(navigator.onLine);
		const goOnline = () => setIsOnline(true);
		const goOffline = () => setIsOnline(false);
		window.addEventListener("online", goOnline);
		window.addEventListener("offline", goOffline);
		return () => {
			window.removeEventListener("online", goOnline);
			window.removeEventListener("offline", goOffline);
		};
	}, []);

	const [voiceEnabled, setVoiceEnabled] = useState(true);

	const speakText = (text: string, lang: string) => {
		if (typeof window === "undefined" || !window.speechSynthesis) return;
		window.speechSynthesis.cancel();
		const utterance = new SpeechSynthesisUtterance(text);
		const langMap: Record<string, string> = {
			en: "en-US",
			hi: "hi-IN",
			pa: "pa-IN",
			bn: "bn-IN",
			te: "te-IN",
			mr: "mr-IN",
			ta: "ta-IN",
			ur: "ur-PK",
			gu: "gu-IN",
			kn: "kn-IN",
			or: "or-IN",
			ml: "ml-IN",
			as: "as-IN",
		};
		utterance.lang = langMap[lang] || "en-US";
		window.speechSynthesis.speak(utterance);
	};

	useEffect(() => {
		if (started && aiQuestion && voiceEnabled) {
			speakText(aiQuestion, language);
		} else {
			if (typeof window !== "undefined" && window.speechSynthesis) {
				window.speechSynthesis.cancel();
			}
		}
		return () => {
			if (typeof window !== "undefined" && window.speechSynthesis) {
				window.speechSynthesis.cancel();
			}
		};
	}, [aiQuestion, started, language, voiceEnabled]);

	// Dynamically update the initial greeting when the language is changed
	useEffect(() => {
		if (started && chatHistory.length <= 1) {
			const greet = INITIAL_GREETINGS[language] || INITIAL_GREETINGS["en"];
			setAiQuestion(greet);
			setChatHistory([{ role: "assistant", content: greet }]);
		}
	}, [language, started]);

	const [historyDetails, setHistoryDetails] = useState<any>(null);
	const [loadingDetails, setLoadingDetails] = useState(false);
	const hasInitializedInputs = useRef(false);

	useEffect(() => {
		if (historyDetails && !hasInitializedInputs.current) {
			const name = historyDetails.patient_name || "";
			if (name && !name.startsWith("Patient ")) {
				setPatientNameInput(name);
			} else {
				setPatientNameInput("");
			}
			setAadhaarInput(historyDetails.aadhaar_id || "");
			hasInitializedInputs.current = true;
		}
	}, [historyDetails]);

	const flatPrescriptions = (historyDetails?.prescriptions || []).flatMap((p: any) =>
		(p.items || []).map((item: any) => ({
			...item,
			id: p.id,
			status: p.status,
			created_at: p.created_at
		}))
	);

	const fetchPatientHistoryDetails = async (hId: string, pToken: string) => {
		setLoadingDetails(true);
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/histories/${hId}?patient_token=${pToken}&t=${Date.now()}`);
			if (res.ok) {
				const data = await res.json();
				setHistoryDetails(data);
				// Sync chatHistory if we already have messages in history
				if (data.messages && data.messages.length > 0) {
					const formatted = data.messages.map((m: any) => ({
						role: m.role,
						content: m.content
					}));
					setChatHistory(formatted);
					// Set last question as active AI question
					const lastMsg = [...data.messages].reverse().find((m: any) => m.role === "assistant");
					if (lastMsg) {
						setAiQuestion(lastMsg.content);
					}
				}
			}
		} catch (err) {
			console.error("Error fetching patient history details:", err);
		} finally {
			setLoadingDetails(false);
		}
	};

	// Resolve pre-screening token on load
	useEffect(() => {
		if (token) {
			setResolvingToken(true);
			fetch(`${BACKEND_HTTP}/api/pre-screening/${token}`)
				.then((res) => {
					if (!res.ok) throw new Error("Invalid or expired pre-screening link");
					return res.json();
				})
				.then(async (data) => {
					setDoctorID(data.doctor_id);
					setDoctorName(data.doctor_name);
					if (data.existing) {
						setHistoryId(data.history_id);
						// Use the patient_token from the history, not the pre-screening token
						setPatientToken(data.patient_token);
						await fetchPatientHistoryDetails(data.history_id, data.patient_token);
						setStarted(true);
						setIsExistingHistory(true);
					}
				})
				.catch((err) => {
					setError(err.message);
				})
				.finally(() => {
					setResolvingToken(false);
				});
		}
	}, [token]);

	const fetchPatientOrders = async (pToken?: string) => {
		const tokenToUse = pToken || patientToken || token;
		if (!tokenToUse) return;
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/medicine-orders?patient_token=${tokenToUse}&t=${Date.now()}`);
			if (res.ok) {
				const data = await res.json();
				setPatientOrders(data);
			}
		} catch (err) {
			console.error("Error fetching patient medicine orders:", err);
		}
	};

	// Fetch access requests and medicine orders once history is created
	useEffect(() => {
		if (historyId && patientToken) {
			fetchAccessRequests();
			fetchPatientOrders(patientToken);
		}
	}, [historyId, patientToken, declinedCallRoomId, showDeliveryModal]);

	const fetchAccessRequests = async () => {
		if (!historyId || !patientToken) return;
		try {
			const res = await fetch(`${BACKEND_HTTP}/api/histories/${historyId}?patient_token=${patientToken}&t=${Date.now()}`);
			if (res.ok) {
				const data = await res.json();
				if (data.access_requests) {
					setAccessRequests(data.access_requests);
				} else {
					setAccessRequests([]);
				}
				if (data.active_call_room_id) {
					if (declinedCallRoomId !== data.active_call_room_id) {
						setIncomingCallRoomId(data.active_call_room_id);
					}
				} else {
					setIncomingCallRoomId(null);
					setDeclinedCallRoomId(null);
				}
			}
		} catch (err) {
			console.error("Error fetching access requests:", err);
		}
	};

	const handleAcceptCall = () => {
		if (incomingCallRoomId) {
			window.location.href = `/online/patient/${incomingCallRoomId}`;
		}
	};

	const handleDeclineCall = () => {
		if (incomingCallRoomId) {
			setDeclinedCallRoomId(incomingCallRoomId);
			setIncomingCallRoomId(null);
		}
	};

	const startPreScreening = () => {
		setStarted(true);
	};

	// Unified Answer Submitter
	const submitAnswer = async (audioBlob?: Blob, textAnswer?: string) => {
		if (isProcessingRef.current || isProcessing) return;
		isProcessingRef.current = true;
		setIsProcessing(true);

		let userText = textAnswer || "";

		try {
			let currentHistoryId = historyId;
			let currentPatientToken = patientToken;

			// First Meaningful Interaction creates the history record!
			if (!currentHistoryId) {
				const createHistoryRes = await fetch(`${BACKEND_HTTP}/api/histories`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						doctor_id: doctorID || "",
						condition_category: "Checking Symptoms", // Will be updated by FastAPI symptom extractor
						patient_name: patientNameInput.trim() || ("Patient " + new Date().toLocaleDateString()),
						aadhaar_id: aadhaarInput.trim() || "",
					}),
				});

				if (!createHistoryRes.ok) throw new Error("Failed to initialize health history");
				const hData = await createHistoryRes.json();
				currentHistoryId = hData.history_id;
				currentPatientToken = hData.patient_token;
				setHistoryId(hData.history_id);
				setPatientToken(hData.patient_token);
			}

			// If it's an audio submission
			if (audioBlob) {
				const formData = new FormData();
				let ext = "webm";
				const mime = audioBlob.type.toLowerCase();
				if (mime.includes("wav")) ext = "wav";
				else if (mime.includes("mp4") || mime.includes("m4a")) ext = "m4a";
				else if (mime.includes("ogg") || mime.includes("opus")) ext = "ogg";
				else if (mime.includes("webm")) ext = "webm";
				else if (mime.includes("aac")) ext = "aac";

				formData.append("audio", audioBlob, `voice.${ext}`);
				formData.append("language", language);
				formData.append("chat_history", JSON.stringify(chatHistory));

				// Attach inline interview image for AI visual analysis if the patient selected one
				if (interviewImage) {
					formData.append("image", interviewImage, interviewImage.name);
				}

				const res = await fetch(`${BACKEND_HTTP}/api/pre-screening/${currentHistoryId}/interview`, {
					method: "POST",
					body: formData,
				});

				if (!res.ok) throw new Error("Interview service failed");
				const data = await res.json();

				userText = data.transcript;

				// Strip [IMAGE_REQUESTED] tag from displayed question and trigger the upload banner
				const rawQuestion: string = data.next_question || "";
				const imageWasRequested = rawQuestion.includes("[IMAGE_REQUESTED]");
				const cleanQuestion = rawQuestion.replace(/\[IMAGE_REQUESTED\]/g, "").trim();

				if (imageWasRequested) {
					setImageUploadRequested(true);
				}

				setAiQuestion(cleanQuestion);
				setChatHistory((prev) => [
					...prev,
					{ role: "user", content: data.transcript },
					{ role: "assistant", content: cleanQuestion },
				]);

				// Reset interview image after submission (whether or not it was sent)
				setInterviewImage(null);
				setInterviewImagePreview(null);
			} else if (userText.trim().length > 0) {
				// Text submission (fallback)
				// We call the interview api by mock posting empty audio or just text completion
				// For text, we can update FastAPI or mock it.
				// Let's implement text interview endpoint or mock the response
				setChatHistory((prev) => [...prev, { role: "user", content: userText }]);
				
				// Standard LLM next question call
				const messages = [...chatHistory, { role: "user", content: userText }];
				
				// Post to Go message endpoint
				await fetch(`${BACKEND_HTTP}/api/histories/${currentHistoryId}/messages`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ role: "user", content: userText }),
				});

				// Let's simulate next question via LLM (could call python completions but let's mock it for local offline/resilience)
				const fallbackQuestions: Record<string, string> = {
					en: "Have you had a fever or trouble breathing?",
					hi: "क्या आपको बुखार या सांस लेने में कठिनाई है?",
					pa: "ਕੀ ਤੁਹਾਨੂੰ ਬੁਖਾਰ ਜਾਂ ਸਾਹ ਲੈਣ ਵਿੱਚ ਤਕਲੀਫ ਹੈ?",
					bn: "আপনার কি জ্বর বা শ্বাসকষ্টের সমস্যা হচ্ছে?",
					te: "మీకు జ్వరం లేదా శ్వాస తీసుకోవడంలో ఇబ్బంది ఉందా?",
					mr: "तुम्हाला ताप किंवा श्वास घेण्यास त्रास होत आहे का?",
					ta: "உங்களுக்கு காய்ச்சல் அல்லது மூச்சு திணறல் உள்ளதா?",
					ur: "کیا آپ کو بخار یا سانس لینے میں دشواری ہے؟",
					gu: "શું તમને તાવ કે શ્વાસ લેવામાં તકલીફ છે?",
					kn: "ನಿಮಗೆ ಜ್ವರ ಅಥವಾ ಉಸಿರಾಟದ ತೊಂದರೆ ಇದೆಯೇ?",
					or: "ଆପଣଙ୍କର ଜ୍ୱର କିମ୍ବା ଶ୍ୱାસକ୍ରିୟାରେ କଷ୍ଟ ହେଉଛି କି?",
					ml: "നിങ്ങൾക്ക് പനിയോ ശ്വാസതടസ്സമോ ഉണ്ടോ?",
					as: "আপোনাৰ জ্বৰ বা উশাহ লোৱাত কষ্ট হৈছে নেকি?"
				};
				const nextQ = fallbackQuestions[language] || fallbackQuestions["en"];
				
				await fetch(`${BACKEND_HTTP}/api/histories/${currentHistoryId}/messages`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ role: "assistant", content: nextQ }),
				});

				setAiQuestion(nextQ);
				setChatHistory((prev) => [...prev, { role: "assistant", content: nextQ }]);
				setPatientAnswerText("");
			}

			if (currentHistoryId && currentPatientToken) {
				fetchPatientHistoryDetails(currentHistoryId, currentPatientToken);
			}
		} catch (err: any) {
			console.error(err);
			// Save offline if connection fails
			if (!isOnline) {
				// IndexedDB offline queueing strategy
				saveAnswerOffline(audioBlob, userText);
			}
		} finally {
			isProcessingRef.current = false;
			setIsProcessing(false);
		}
	};

	const saveAnswerOffline = (audioBlob?: Blob, textAnswer?: string) => {
		// Mock local IndexedDB queueing
		alert(t.offlineStatus);
		setChatHistory((prev) => [
			...prev,
			{ role: "user", content: textAnswer || "[Voice Recorded Offline]" },
			{ role: "assistant", content: "Saved locally. Awaiting network sync..." },
		]);
	};

	// HTML5 Microphone Recorder
	const startRecording = async () => {
		try {
			const s = await navigator.mediaDevices.getUserMedia({ audio: true });
			const mediaRecorder = new MediaRecorder(s);
			mediaRecorderRef.current = mediaRecorder;
			audioChunksRef.current = [];

			mediaRecorder.ondataavailable = (event) => {
				if (event.data.size > 0) {
					audioChunksRef.current.push(event.data);
				}
			};

			mediaRecorder.onstop = () => {
				const mimeType = mediaRecorder.mimeType || "audio/webm";
				const blob = new Blob(audioChunksRef.current, { type: mimeType });
				s.getTracks().forEach((track) => track.stop());
				submitAnswer(blob);
			};

			mediaRecorder.start();
			setIsRecording(true);
		} catch (err) {
			console.error(err);
		}
	};

	const stopRecording = () => {
		if (mediaRecorderRef.current && isRecording) {
			mediaRecorderRef.current.stop();
			setIsRecording(false);
		}
	};

	// Handler for selecting an image to send to the AI during the interview
	const handleInterviewImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (!file) return;
		setInterviewImage(file);
		// Create an object URL for preview thumbnail
		const url = URL.createObjectURL(file);
		setInterviewImagePreview(url);
		// Clear the [IMAGE_REQUESTED] banner now that the patient has picked an image
		setImageUploadRequested(false);
		// Reset input value so the same file can be re-selected if cleared
		if (interviewImageInputRef.current) interviewImageInputRef.current.value = "";
	};

	const clearInterviewImage = () => {
		if (interviewImagePreview) URL.revokeObjectURL(interviewImagePreview);
		setInterviewImage(null);
		setInterviewImagePreview(null);
	};

	// Record/Attachment Upload Handler
	// Record/Attachment File Selection Handler
	const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (!file) return;
		setSelectedFile(file);
		// Strip extension from filename as a default title recommendation
		const lastDotIdx = file.name.lastIndexOf('.');
		const nameWithoutExt = lastDotIdx !== -1 ? file.name.substring(0, lastDotIdx) : file.name;
		setUploadTitle(nameWithoutExt);
		setUploadType(file.type.includes("image") ? "x-ray" : "other");
	};

	// Record/Attachment Actual Upload Handler
	const handleActualUpload = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!selectedFile || !historyId || !patientToken) return;

		setUploading(true);
		setUploadSuccess(false);

		const formData = new FormData();
		formData.append("file", selectedFile);
		formData.append("health_history_id", historyId);
		formData.append("patient_token", patientToken);
		formData.append("title", uploadTitle.trim() || selectedFile.name);
		formData.append("type", uploadType);

		try {
			const res = await fetch(`${BACKEND_HTTP}/api/attachments/upload`, {
				method: "POST",
				body: formData,
			});
			if (res.ok) {
				setUploadSuccess(true);
				setSelectedFile(null);
				setUploadTitle("");
				fetchPatientHistoryDetails(historyId, patientToken);
				setTimeout(() => setUploadSuccess(false), 3000);
			}
		} catch (err) {
			console.error("Upload failed", err);
		} finally {
			setUploading(false);
		}
	};

	// Accept/Decline doctor access request
	const handleConsentResponse = async (requestId: string, accept: boolean) => {
		if (!historyId || !patientToken) return;
		try {
			const action = accept ? "accept" : "decline";
			const res = await fetch(`${BACKEND_HTTP}/api/access-requests/${requestId}/${action}?patient_token=${patientToken}`, {
				method: "POST",
			});
			if (res.ok) {
				fetchAccessRequests();
				fetchPatientHistoryDetails(historyId, patientToken);
			}
		} catch (err) {
			console.error("Failed to respond to consent request:", err);
		}
	};

	const handleSaveProfile = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!historyId || !patientToken || !patientNameInput.trim()) return;

		setSavingProfile(true);
		setProfileSaveSuccess(false);

		try {
			const res = await fetch(`${BACKEND_HTTP}/api/histories/${historyId}?patient_token=${patientToken}`, {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					patient_name: patientNameInput,
					aadhaar_id: aadhaarInput,
				}),
			});

			if (res.ok) {
				setProfileSaveSuccess(true);
				fetchPatientHistoryDetails(historyId, patientToken);
				setTimeout(() => {
					setProfileSaveSuccess(false);
					setIsEditingProfile(false);
				}, 1500);
			}
		} catch (err) {
			console.error(err);
		} finally {
			setSavingProfile(false);
		}
	};

	if (resolvingToken) {
		return (
			<div className="min-h-screen flex items-center justify-center bg-white text-neutral-900">
				<span className="text-[10px] sm:text-xs font-mono uppercase tracking-[0.12em] sm:tracking-[0.25em] text-neutral-400 flex flex-col sm:flex-row items-center gap-2">
					<span>Loading VITALVOICE Checkup</span>
					<span className="flex gap-1 items-center justify-center pl-1">
						<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_0ms]" />
						<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_200ms]" />
						<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_400ms]" />
					</span>
				</span>
			</div>
		);
	}

	if (error) {
		return (
			<div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
				<h2 className="text-xl font-bold font-['Space_Grotesk'] text-red-500 mb-2">Checkup Link Invalid</h2>
				<p className="text-xs text-neutral-500 max-w-sm mb-4 leading-relaxed">
					{error}. Please check the URL shared by your doctor or contact their clinic.
				</p>
			</div>
		);
	}

	return (
		<div className="min-h-screen bg-white text-neutral-900 flex flex-col relative overflow-hidden">
			<DotPattern
				className={cn(
					"[mask-image:radial-gradient(ellipse_at_center,white_30%,transparent_70%)]",
					"text-neutral-200/60"
				)}
				width={22}
				height={22}
				cr={0.9}
			/>

			{/* Incoming Call Dialog */}
			{incomingCallRoomId && (
				<div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
					<div className="bg-white border border-neutral-200 rounded-3xl p-6 shadow-2xl max-w-sm w-full text-center space-y-6 animate-in fade-in zoom-in-95 duration-200">
						<div className="relative mx-auto h-20 w-20 flex items-center justify-center rounded-full bg-orange-100 text-orange-600">
							<span className="absolute inset-0 rounded-full bg-orange-400/20 animate-ping" />
							<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
								<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
								<circle cx="12" cy="13" r="4" />
							</svg>
						</div>
						<div>
							<h3 className="text-lg font-bold font-['Space_Grotesk'] text-neutral-900">Incoming Video Call</h3>
							<p className="text-xs text-neutral-500 mt-1">
								{doctorName
									? (doctorName.trim().toLowerCase().startsWith("dr") ? doctorName.trim() : `Dr. ${doctorName.trim()}`)
									: "your doctor"
								} is calling you for consultation.
							</p>
						</div>
						<div className="flex gap-3">
							<button
								onClick={handleDeclineCall}
								className="flex-1 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 py-3 text-xs font-bold uppercase tracking-wider transition-colors"
							>
								Decline
							</button>
							<button
								onClick={handleAcceptCall}
								className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-3 text-xs font-bold uppercase tracking-wider transition-colors shadow-lg shadow-emerald-600/20"
							>
								Accept Call
							</button>
						</div>
					</div>
				</div>
			)}

			{toastError && (
				<div className="fixed bottom-4 right-4 z-50 animate-slide-up">
					<div className="bg-red-600 text-white rounded-lg shadow-lg px-4 py-3 min-w-[280px] max-w-sm">
						<div className="font-bold text-sm">{toastError.title}</div>
						{toastError.detail && <div className="text-xs opacity-90 mt-1">{toastError.detail}</div>}
					</div>
				</div>
			)}

			{/* Selected Shop / Order Details Popup Modal */}
			{selectedShopModal && (
				<div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-neutral-900/60 backdrop-blur-xs">
					<div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150 font-sans">
						<div className="flex items-center justify-between border-b border-neutral-100 pb-3 mb-4">
							<div className="flex items-center gap-2">
								<span className="text-xl">🏪</span>
								<div>
									<h3 className="text-base font-bold font-['Space_Grotesk'] text-neutral-900">
										{selectedShopModal.status === "awarded" || selectedShopModal.winner_shop_name
											? "Winning Pharmacy Details"
											: "Medicine Delivery Bidding Status"}
									</h3>
									<p className="text-[10px] text-neutral-500 font-mono">Order ID: #{selectedShopModal.id.slice(0, 8)}</p>
								</div>
							</div>
							<button
								onClick={() => setSelectedShopModal(null)}
								className="text-neutral-400 hover:text-neutral-700 text-xl font-bold p-1 cursor-pointer"
							>
								✕
							</button>
						</div>

						{selectedShopModal.status === "awarded" || selectedShopModal.winner_shop_name ? (
							/* Winning Shop Full Details */
							<div className="space-y-4">
								<div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-emerald-900 space-y-1">
									<div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
										Winning Bid Accepted
									</div>
									<div className="text-2xl font-black font-['Space_Grotesk'] text-emerald-800">
										₹{(selectedShopModal.winner_price ?? selectedShopModal.lowest_bid ?? 0).toFixed(2)}
									</div>
									<div className="text-xs text-emerald-700 font-medium">
										{selectedShopModal.supply_days || 30} Days Supply · Home Delivery Confirmed
									</div>
								</div>

								<div className="space-y-3 text-xs">
									<div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-100 space-y-2.5">
										<div className="flex justify-between items-start">
											<div>
												<div className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
													Medical Shop Name
												</div>
												<div className="font-bold text-neutral-900 text-sm mt-0.5">
													{selectedShopModal.winner_shop_name || "Partner Pharmacy"}
												</div>
											</div>
											<span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 font-bold rounded-md text-[9px] uppercase">
												Licensed
											</span>
										</div>

										{selectedShopModal.winner_shop_phone && (
											<div className="flex justify-between items-center pt-2 border-t border-neutral-200/60">
												<div>
													<div className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
														Contact Phone
													</div>
													<div className="font-mono font-bold text-neutral-800 text-xs">
														{selectedShopModal.winner_shop_phone}
													</div>
												</div>
												<a
													href={`tel:${selectedShopModal.winner_shop_phone}`}
													className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors shadow-2xs"
												>
													📞 Call Shop
												</a>
											</div>
										)}

										{selectedShopModal.winner_shop_address && (
											<div className="pt-2 border-t border-neutral-200/60">
												<div className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
													Shop Location & Address
												</div>
												<div className="text-neutral-700 mt-0.5">
													{selectedShopModal.winner_shop_address}, {selectedShopModal.winner_shop_city}
												</div>
											</div>
										)}

										{selectedShopModal.winner_shop_license && (
											<div className="pt-2 border-t border-neutral-200/60 flex justify-between items-center">
												<span className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
													Drug License No
												</span>
												<span className="font-mono text-[10px] text-neutral-600 font-bold">
													{selectedShopModal.winner_shop_license}
												</span>
											</div>
										)}
									</div>

									<div className="p-3 bg-neutral-50 rounded-xl border border-neutral-100 space-y-1">
										<div className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
											Delivery Destination Address
										</div>
										<div className="text-neutral-800 font-medium">
											📍 {selectedShopModal.delivery_address}
										</div>
										<div className="text-[10px] text-neutral-400 font-mono">
											Contact: {selectedShopModal.phone}
										</div>
									</div>
								</div>

								<button
									onClick={() => setSelectedShopModal(null)}
									className="w-full py-3 bg-neutral-900 text-white rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-neutral-800 transition-colors cursor-pointer"
								>
									Close Details
								</button>
							</div>
						) : (
							/* Live Bidding Status Info */
							<div className="space-y-4">
								<div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-900 space-y-1 text-center">
									<div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
										2-Hour Pharmacy Bidding Active
									</div>
									<div className="text-2xl font-black font-['Space_Grotesk'] text-amber-900">
										{selectedShopModal.bid_count} Bids Received
									</div>
									<div className="text-xs text-amber-800 font-medium">
										{selectedShopModal.lowest_bid
											? `Current Lowest Offer: ₹${selectedShopModal.lowest_bid.toFixed(2)}`
											: "Waiting for local pharmacy offers..."}
									</div>
								</div>

								<div className="text-xs text-neutral-600 bg-neutral-50 p-3 rounded-xl border border-neutral-100 space-y-2">
									<div className="flex justify-between items-center">
										<span className="text-neutral-400">Delivery Address:</span>
										<span className="font-bold text-neutral-800 truncate max-w-[200px]">
											{selectedShopModal.delivery_address}
										</span>
									</div>
									<div className="flex justify-between items-center">
										<span className="text-neutral-400">Supply Days:</span>
										<span className="font-bold text-neutral-800">{selectedShopModal.supply_days} Days</span>
									</div>
									<div className="flex justify-between items-center">
										<span className="text-neutral-400">Bidding Closes At:</span>
										<span className="font-mono text-neutral-700">
											{new Date(selectedShopModal.bid_closes_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
										</span>
									</div>
								</div>

								<p className="text-[10px] text-neutral-400 leading-relaxed text-center">
									Verified local medical shops are competing to offer you the lowest price. When 2 hours elapse, the lowest bidder automatically wins your delivery!
								</p>

								<button
									onClick={() => setSelectedShopModal(null)}
									className="w-full py-3 bg-neutral-900 text-white rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-neutral-800 transition-colors cursor-pointer"
								>
									Close
								</button>
							</div>
						)}
					</div>
				</div>
			)}

			{/* Medicine Home Delivery Modal */}
			{showDeliveryModal && (
				<MedicineDeliveryModal
					historyId={historyId || ""}
					patientToken={patientToken || token}
					patientName={historyDetails?.patient_name || "Patient"}
					onClose={() => setShowDeliveryModal(false)}
					onSuccess={() => {
						if (historyId && patientToken) {
							fetchPatientHistoryDetails(historyId, patientToken);
						}
					}}
				/>
			)}

			{/* Emergency Ambulance Confirmation Modal */}
			{showAmbulanceModal && (
				<div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/45 backdrop-blur-md p-4">
					<div className="bg-white border border-neutral-200/90 rounded-2xl p-6 shadow-2xl max-w-md w-full text-center space-y-5 animate-in fade-in zoom-in-95 duration-200 relative overflow-hidden">
						{/* Subtle top indicator bar */}
						<div className="absolute top-0 left-0 right-0 h-1.5 bg-red-600 animate-pulse" />

						<div className="flex items-center justify-between border-b border-neutral-100 pb-3">
							<div className="flex items-center gap-2">
								<span className="relative flex h-2.5 w-2.5">
									<span className="absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75 animate-ping" />
									<span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-600" />
								</span>
								<h3 className="text-sm font-bold font-['Space_Grotesk'] text-neutral-900 uppercase tracking-wider">
									Emergency Medical Dispatch
								</h3>
							</div>
							<button
								onClick={() => setShowAmbulanceModal(false)}
								className="text-neutral-400 hover:text-neutral-900 text-xs p-1"
							>
								✕
							</button>
						</div>

						<div className="text-left bg-red-50/60 border border-red-200/60 rounded-xl p-3.5 flex items-start gap-3">
							<div className="h-8 w-8 rounded-full bg-red-600 text-white flex items-center justify-center text-sm shrink-0 shadow-sm">
								🚨
							</div>
							<div className="text-xs text-neutral-700 leading-relaxed">
								<span className="font-bold text-red-900 block mb-0.5">Immediate Triage &amp; Alert</span>
								Dispatching an ambulance will immediately alert Dr. {doctorName || "your physician"} on their dashboard with your location and symptoms.
							</div>
						</div>

						<form onSubmit={handleConfirmAmbulanceCall} className="space-y-4 text-left">
							<div>
								<div className="flex items-center justify-between mb-1">
									<label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
										Current Location / Address
									</label>
									<button
										type="button"
										onClick={handleFetchCurrentLocation}
										disabled={fetchingLocation}
										className="text-[10px] font-bold text-orange-600 hover:text-orange-700 transition-colors flex items-center gap-1 uppercase tracking-wider disabled:opacity-50"
									>
										{fetchingLocation ? (
											<span className="animate-spin">⏳</span>
										) : (
											<span>📍</span>
										)}
										<span>{fetchingLocation ? "Detecting..." : "Use Current GPS"}</span>
									</button>
								</div>
								<input
									type="text"
									value={ambulanceLocation}
									onChange={(e) => setAmbulanceLocation(e.target.value)}
									placeholder="e.g. Flat 402, Block B, Green Park Apartments"
									className="w-full rounded-xl border border-neutral-200 px-3.5 py-2 text-xs bg-white focus:border-neutral-900 focus:outline-none"
								/>
							</div>

							<div>
								<label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
									Contact Phone Number
								</label>
								<input
									type="tel"
									value={ambulanceContact}
									onChange={(e) => setAmbulanceContact(e.target.value)}
									placeholder="e.g. +91 9876543210"
									className="w-full rounded-xl border border-neutral-200 px-3.5 py-2 text-xs bg-white focus:border-neutral-900 focus:outline-none font-mono text-neutral-900"
								/>
							</div>

							<div className="flex gap-2.5 pt-2">
								<button
									type="button"
									onClick={() => setShowAmbulanceModal(false)}
									className="flex-1 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors"
								>
									Cancel
								</button>
								<button
									type="submit"
									disabled={ambulanceCalling}
									className="flex-1 rounded-xl bg-red-600 hover:bg-red-700 text-white py-2.5 text-xs font-bold uppercase tracking-wider transition-all shadow-md shadow-red-600/20 flex items-center justify-center gap-1.5 disabled:bg-neutral-300"
								>
									{ambulanceCalling ? "Dispatching..." : "Confirm & Call"}
								</button>
							</div>
						</form>

						<div className="pt-2 border-t border-neutral-100 text-[10px] text-neutral-400 font-mono flex items-center justify-between">
							<span>National Emergency Services:</span>
							<a href="tel:108" className="text-red-600 font-bold underline">Dial 108 (India)</a>
						</div>
					</div>
				</div>
			)}

			{/* Top Bar with Language Switcher & Call Ambulance */}
			<header className="relative z-40 border-b border-neutral-100 bg-white/90 backdrop-blur-sm px-3 py-2.5 sm:px-6 flex items-center justify-between gap-2">
				<div className="flex items-center gap-1.5 font-['Space_Grotesk'] text-xs sm:text-sm font-bold tracking-tight shrink-0">
					<img
						src="/images/logo/logo.jpeg"
						alt="VITALVOICE Logo"
						className="h-5 w-5 sm:h-6 sm:w-6 rounded object-cover shrink-0"
					/>
					<span className="text-orange-500 ml-0.5">VITAL</span>
					<span className="text-neutral-900 -ml-1">VOICE</span>

					{/* Online status indicator */}
					<span className="flex items-center gap-1 ml-1 shrink-0">
						<span className={cn("h-1.5 w-1.5 rounded-full shrink-0", isOnline ? "bg-emerald-500" : "bg-red-500 animate-pulse")} />
					</span>
				</div>

				{/* Tab Switcher (Only if existing history) */}
				{isExistingHistory && historyDetails && (
					<div className="flex items-center justify-center gap-1.5 sm:gap-3 bg-neutral-100/80 p-1 rounded-xl">
						<button
							onClick={() => setActiveTab("interview")}
							className={cn(
								"px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-lg text-[9px] sm:text-xs font-bold uppercase tracking-wider transition-all outline-none whitespace-nowrap",
								activeTab === "interview" 
									? "bg-white text-orange-600 shadow-xs" 
									: "text-neutral-500 hover:text-neutral-900"
							)}
						>
							AI Pre-Screening
						</button>
						<button
							onClick={() => setActiveTab("dashboard")}
							className={cn(
								"px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-lg text-[9px] sm:text-xs font-bold uppercase tracking-wider transition-all outline-none whitespace-nowrap",
								activeTab === "dashboard" 
									? "bg-white text-orange-600 shadow-xs" 
									: "text-neutral-500 hover:text-neutral-900"
							)}
						>
							My Records &amp; Dashboard
						</button>
					</div>
				)}

				<div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
					{/* Call Ambulance Header Button */}
					<button
						onClick={() => setShowAmbulanceModal(true)}
						className="bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[9px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1 shrink-0 whitespace-nowrap shadow-2xs"
					>
						<span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2 shrink-0">
							<span className="absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75 animate-ping" />
							<span className="relative inline-flex h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-red-600" />
						</span>
						<span>Ambulance</span>
					</button>

					<div className="flex items-center shrink-0">
						<select
							value={language}
							onChange={(e) => setLanguage(e.target.value as any)}
							className="bg-neutral-50 border border-neutral-200 rounded-md px-1.5 py-1 text-[9px] sm:text-[10px] font-bold text-neutral-600 focus:outline-none focus:ring-1 focus:ring-orange-500 shrink-0"
						>
							<option value="en">ENGLISH (EN)</option>
							<option value="hi">हिंदी (HINDI)</option>
							<option value="pa">ਪੰਜਾਬੀ (PUNJABI)</option>
							<option value="bn">বাংলা (BENGALI)</option>
							<option value="te">తెలుగు (TELUGU)</option>
							<option value="mr">मराठी (MARATHI)</option>
							<option value="ta">தமிழ் (TAMIL)</option>
							<option value="ur">اردو (URDU)</option>
							<option value="gu">ગુજરાતી (GUJARATI)</option>
							<option value="kn">ಕನ್ನಡ (KANNADA)</option>
							<option value="or">ଓଡ଼ିଆ (ODIA)</option>
							<option value="ml">മലയാളം (MALAYALAM)</option>
							<option value="as">অসমীয়া (ASSAMESE)</option>
						</select>
					</div>
				</div>
			</header>

			{/* Main Screen */}
			<div className={cn(
				"flex-1 flex items-center justify-center p-3 sm:p-6 relative z-10 w-full mx-auto",
				(historyDetails && activeTab === "dashboard") ? "max-w-6xl" : "max-w-2xl"
			)}>
				{!started ? (
					/* Intro Screen */
					<div className="bg-white border border-neutral-200/80 rounded-2xl p-8 shadow-sm text-center">
						<h2 className="text-2xl font-bold font-['Space_Grotesk'] text-neutral-900 mb-2">
							{t.welcome}
						</h2>
						{doctorName && (
							<div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 border border-orange-100 text-[10px] sm:text-xs font-bold text-orange-600 uppercase tracking-wider mb-4">
								{doctorName.trim().toLowerCase().startsWith("dr") ? doctorName.trim() : `Dr. ${doctorName.trim()}`}
							</div>
						)}
						<p className="text-xs text-neutral-500 leading-relaxed mb-6 max-w-md mx-auto">
							{t.instructions}
						</p>
						<button
							onClick={startPreScreening}
							className="rounded-lg bg-neutral-950 text-white px-8 py-3 text-xs font-bold uppercase tracking-widest hover:bg-neutral-800 transition-colors"
						>
							{t.start}
						</button>
					</div>
				) : (activeTab === "dashboard" && historyDetails) ? (
					/* Patient Dashboard View */
					<div className="w-full flex flex-col gap-6 text-left">
						{/* Welcome / Header */}
						<div className="border-b border-neutral-100 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
							<div>
								<h2 className="text-2xl font-bold font-['Space_Grotesk'] text-neutral-900">
									Welcome, {historyDetails.patient_name || "Patient"}
								</h2>
								<p className="text-xs text-neutral-400 mt-1">
									View your clinical pre-screening timeline, medical records, and prescriptions.
								</p>
							</div>
							{doctorName && (
								<div className="shrink-0 flex items-center gap-1.5 text-neutral-500 text-[10px] sm:text-xs font-mono uppercase tracking-wider bg-neutral-50 px-2.5 py-1 rounded-lg border border-neutral-100">
									<span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
									<span>Clinician: {doctorName.trim().toLowerCase().startsWith("dr") ? doctorName.trim() : `Dr. ${doctorName.trim()}`}</span>
								</div>
							)}
						</div>

						{/* Active Ambulance Dispatched Banner */}
						{ambulanceDispatched && (
							<div className="bg-red-500 text-white rounded-2xl p-5 shadow-lg shadow-red-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-in fade-in slide-in-from-top-4 duration-300">
								<div className="flex items-start gap-3">
									<div className="h-10 w-10 rounded-full bg-white/20 flex items-center justify-center text-xl shrink-0">
										🚨
									</div>
									<div>
										<div className="font-bold text-sm font-['Space_Grotesk'] uppercase tracking-wider flex items-center gap-2">
											<span>AMBULANCE DISPATCHED</span>
											<span className="h-2 w-2 rounded-full bg-white animate-ping" />
										</div>
										<p className="text-xs opacity-95 mt-0.5 leading-relaxed">
											Emergency ambulance request has been sent to doctor dashboard and response team.
										</p>
									</div>
								</div>
								<div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
									<a
										href="tel:108"
										className="flex-1 sm:flex-initial text-center bg-white hover:bg-neutral-100 text-red-600 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider shadow transition-colors"
									>
										Call 108 Direct
									</a>
								</div>
							</div>
						)}
						{accessRequests.length > 0 && (
							<div className="flex flex-col gap-3">
								{accessRequests.map((req) => (
									<div key={req.id} className="bg-amber-50/20 border border-amber-200 rounded-2xl p-5 shadow-sm">
										<h3 className="text-xs font-bold uppercase tracking-wider text-amber-600 mb-2 flex items-center gap-1.5">
											<span className="relative flex h-2 w-2">
												<span className="absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-60 tv-pulse-dot" />
												<span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
											</span>
											{t.consentHeader || "Access Request"}
										</h3>
										<p className="text-xs text-neutral-600 leading-relaxed mb-4">
											<strong>{req.doctor_name || "Doctor"}</strong> {t.consentDesc || "wants to view your checkup history."}
										</p>
										<div className="flex gap-2 max-w-xs">
											<button
												type="button"
												onClick={() => handleConsentResponse(req.id, true)}
												className="flex-1 rounded-lg bg-neutral-950 text-white py-2 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-800 transition-colors"
											>
												{t.accept || "Grant Access"}
											</button>
											<button
												type="button"
												onClick={() => handleConsentResponse(req.id, false)}
												className="flex-1 rounded-lg border border-neutral-200 bg-white text-neutral-600 py-2 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-50 transition-colors"
											>
												{t.decline || "Decline"}
											</button>
										</div>
									</div>
								))}
							</div>
						)}


						{/* Grid */}
						<div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
							{/* Left Column: Report & Medications */}
							<div className="md:col-span-2 flex flex-col gap-6">
								{/* Mobile Health Profile (Only visible on mobile) */}
								<div className="md:hidden">
									<HealthProfileCard
										historyDetails={historyDetails}
										isEditing={isEditingProfile}
										setIsEditing={setIsEditingProfile}
										nameInput={patientNameInput}
										setNameInput={setPatientNameInput}
										aadhaarInput={aadhaarInput}
										setAadhaarInput={setAadhaarInput}
										onSave={handleSaveProfile}
										saving={savingProfile}
										saveSuccess={profileSaveSuccess}
									/>
								</div>

								{/* Clinical Summary */}
								{historyDetails.report && (
									<div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm text-xs leading-relaxed">
										<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3 font-['Space_Grotesk']">
											Clinical Summary
										</h3>
										<div className="text-neutral-600 font-sans">
											{renderMarkdown(historyDetails.report)}
										</div>
									</div>
								)}

								{/* Prescribed Medications */}
								{flatPrescriptions.length > 0 ? (
									<div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm space-y-4">
										<div className="border-b border-neutral-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
											<div>
												<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 font-['Space_Grotesk']">
													Prescribed Medications
												</h3>
												<p className="text-[10px] text-neutral-500 mt-0.5">
													Prescribed by doctor for your consultation
												</p>
											</div>

											{(() => {
												const activeOrder = patientOrders.find((o: any) => o.history_id === historyId);
												if (!activeOrder) return null;

												const isExpired = new Date(activeOrder.bid_closes_at) <= new Date();
												const isWon = activeOrder.status === "awarded" || !!activeOrder.winner_shop_name;
												const isNoBids = activeOrder.status === "cancelled" || (isExpired && activeOrder.bid_count === 0 && !isWon);

												if (isWon) {
													return (
														<span className="px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1 shrink-0">
															<span>✅</span> Bid Awarded
														</span>
													);
												}
												if (isNoBids) {
													return (
														<span className="px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider bg-red-100 text-red-800 border border-red-200 inline-flex items-center gap-1 shrink-0">
															<span>⚠️</span> No Bids Received
														</span>
													);
												}
												return (
													<span className="px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200 inline-flex items-center gap-1 shrink-0 animate-pulse">
														<span>⏱️</span> 2H Bidding ({activeOrder.bid_count} Bids)
													</span>
												);
											})()}
										</div>

										<div className="space-y-3">
											{flatPrescriptions.map((presc: any, idx: number) => (
												<div key={presc.id || idx} className="p-3 bg-neutral-50 rounded-xl border border-neutral-100 text-xs flex items-center justify-between gap-3">
													<div>
														<div className="font-bold text-neutral-800">{presc.medicine_name}</div>
														{presc.generic_name && (
															<div className="text-[10px] text-neutral-400 mt-0.5">{presc.generic_name}</div>
														)}
														<div className="text-[10px] text-neutral-500 mt-1 font-mono">
															{presc.dose} · {presc.frequency} · {presc.duration} ({presc.timing_instruction})
														</div>
														{presc.notes && (
															<div className="text-[9px] text-neutral-400 mt-1.5 italic">
																Note: {presc.notes}
															</div>
														)}
													</div>
												</div>
											))}
										</div>

										<div className="pt-2 border-t border-neutral-100">
											{(() => {
												const activeOrder = patientOrders.find((o: any) => o.history_id === historyId);
												if (!activeOrder) {
													return (
														<button
															type="button"
															onClick={() => setShowDeliveryModal(true)}
															className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
														>
															<span>🚚 Order Home Delivery of Prescribed Medicine (15 / 30 Days)</span>
														</button>
													);
												}

												const isExpired = new Date(activeOrder.bid_closes_at) <= new Date();
												const isWon = activeOrder.status === "awarded" || !!activeOrder.winner_shop_name;
												const isNoBids = activeOrder.status === "cancelled" || (isExpired && activeOrder.bid_count === 0 && !isWon);

												// State 1: Winning Bid Selected
												if (isWon) {
													const priceDisplay = activeOrder.winner_price ?? activeOrder.lowest_bid ?? 0;
													const shopName = activeOrder.winner_shop_name || "Partner Medical Shop";
													return (
														<button
															type="button"
															onClick={() => setSelectedShopModal(activeOrder)}
															className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
														>
															<span>🎉 Bid Selected: ₹{priceDisplay.toFixed(2)} ({shopName}) — View Shop Details</span>
														</button>
													);
												}

												// State 2: No Bids Received & Bidding Closed
												if (isNoBids) {
													return (
														<button
															type="button"
															onClick={() => setShowDeliveryModal(true)}
															className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm"
														>
															<span>🔄 No Bids Received · Click to Retry Bidding</span>
														</button>
													);
												}

												// State 3: Bidding Active / In Progress
												return (
													<button
														type="button"
														onClick={() => setSelectedShopModal(activeOrder)}
														className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm animate-pulse"
													>
														<span>
															⌛ Bidding in Progress ({activeOrder.bid_count} Bids Received
															{activeOrder.lowest_bid ? ` · Lowest: ₹${activeOrder.lowest_bid.toFixed(2)}` : ""})
														</span>
													</button>
												);
											})()}
										</div>
									</div>
								) : (
									<div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm text-center">
										<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-2 font-['Space_Grotesk']">
											Prescribed Medications
										</h3>
										<p className="text-xs text-neutral-400">No medications prescribed yet.</p>
									</div>
								)}

								{/* Document Upload */}
								<div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm space-y-4">
									<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 font-['Space_Grotesk']">
										Upload Diagnostic Reports & Scans
									</h3>
									<p className="text-[10px] text-neutral-400 leading-normal">
										Share your medical records, scan images, or prescriptions with the doctor.
									</p>
									<div className="flex flex-col gap-3">
										<div className="flex items-center gap-3">
											<label className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-50">
												<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
													<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M17 8l-5-5-5 5 M12 3v12" />
												</svg>
												Select File / Photo
												<input
													type="file"
													accept="image/*,application/pdf"
													onChange={handleFileSelect}
													className="hidden"
												/>
											</label>
											{uploading && <span className="text-[10px] text-neutral-400 font-mono tv-pulse-dot">Uploading...</span>}
											{uploadSuccess && <span className="text-[10px] text-emerald-500 font-bold font-mono">Uploaded successfully!</span>}
										</div>

										{selectedFile && (
											<form onSubmit={handleActualUpload} className="bg-neutral-50/70 border border-neutral-200/80 rounded-xl p-3 space-y-3 max-w-md">
												<div className="text-[10px] font-bold text-neutral-600 truncate flex items-center gap-1.5">
													<span className="bg-neutral-200 text-neutral-700 px-1.5 py-0.5 rounded text-[8px]">Selected File</span>
													<span className="font-mono">{selectedFile.name}</span>
												</div>
												<div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
													<div>
														<label className="block text-[9px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
															Document Title *
														</label>
														<input
															type="text"
															required
															value={uploadTitle}
															onChange={(e) => setUploadTitle(e.target.value)}
															placeholder="e.g. Chest X-Ray Left"
															className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-xs bg-white focus:border-neutral-900 focus:outline-none"
														/>
													</div>
													<div>
														<label className="block text-[9px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
															Document Type
														</label>
														<select
															value={uploadType}
															onChange={(e) => setUploadType(e.target.value)}
															className="w-full rounded-lg border border-neutral-200 px-2 py-1.5 text-xs bg-white focus:border-neutral-900 focus:outline-none font-medium"
														>
															<option value="x-ray">X-Ray</option>
															<option value="ct-scan">CT Scan</option>
															<option value="prescription">Prescription</option>
															<option value="report">Lab Report</option>
															<option value="other">Other</option>
														</select>
													</div>
												</div>
												<div className="flex items-center gap-2 pt-1">
													<button
														type="submit"
														disabled={uploading || !uploadTitle.trim()}
														className="rounded-lg bg-orange-500 text-white px-3.5 py-1.5 text-[9px] font-bold uppercase tracking-wider hover:bg-orange-600 disabled:bg-neutral-300"
													>
														{uploading ? "Uploading..." : "Confirm Upload"}
													</button>
													<button
														type="button"
														onClick={() => {
															setSelectedFile(null);
															setUploadTitle("");
														}}
														className="rounded-lg border border-neutral-200 bg-white text-neutral-600 px-3.5 py-1.5 text-[9px] font-bold uppercase tracking-wider hover:bg-neutral-50"
													>
														Cancel
													</button>
												</div>
											</form>
										)}
									</div>
								</div>

								{/* Collapsible Chat History */}
								{chatHistory.length > 0 && (
									<div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm">
										<details className="group">
											<summary className="text-xs font-bold uppercase tracking-wider text-neutral-400 cursor-pointer flex items-center justify-between font-['Space_Grotesk'] select-none outline-none">
												<span>Review Pre-Screening Interview Chat</span>
												<span className="transition-transform group-open:rotate-180">
													<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
														<polyline points="6 9 12 15 18 9" />
													</svg>
												</span>
											</summary>
											<div className="mt-4 flex flex-col gap-3 max-h-80 overflow-y-auto pr-2">
												{chatHistory.map((msg, idx) => (
													<div
														key={idx}
														className={cn(
															"p-3 rounded-xl max-w-[85%] text-xs leading-relaxed text-left",
															msg.role === "user"
																? "bg-neutral-100 self-end text-neutral-800 ml-auto"
																: "bg-orange-50/50 self-start text-neutral-900 border-l-2 border-orange-400"
														)}
													>
														<div className="text-[9px] font-mono text-neutral-400 uppercase mb-1">
															{msg.role === "user" ? "You" : ASSISTANT_NAME}
														</div>
														<p>{msg.content}</p>
													</div>
												))}
											</div>
										</details>
									</div>
								)}
							</div>

							{/* Right Column: Profile, Voice Signals & Document list */}
							<div className="flex flex-col gap-6">
								{/* Desktop Health Profile */}
								<div className="hidden md:block">
									<HealthProfileCard
										historyDetails={historyDetails}
										isEditing={isEditingProfile}
										setIsEditing={setIsEditingProfile}
										nameInput={patientNameInput}
										setNameInput={setPatientNameInput}
										aadhaarInput={aadhaarInput}
										setAadhaarInput={setAadhaarInput}
										onSave={handleSaveProfile}
										saving={savingProfile}
										saveSuccess={profileSaveSuccess}
									/>
								</div>

								{/* Vocal Signals Observations */}
								{historyDetails.timeline && historyDetails.timeline.length > 0 && historyDetails.timeline[historyDetails.timeline.length - 1].voice_signal && (
									<VoiceSignalsCard signal={historyDetails.timeline[historyDetails.timeline.length - 1].voice_signal} />
								)}

								{/* Patient Condition & Triage Status Card */}
								{historyDetails && (
									<div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm space-y-3 text-left">
										<div className="flex items-center justify-between">
											<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 font-['Space_Grotesk']">
												Self Triage Assessment
											</h3>
											<span className={cn(
												"text-[9px] font-bold uppercase px-2 py-0.5 rounded border tracking-wider",
												(historyDetails.triage_level && historyDetails.triage_level.toUpperCase() === "RED")
													? "bg-red-600 text-white border-red-700"
													: (historyDetails.triage_level && historyDetails.triage_level.toUpperCase() === "YELLOW")
													? "bg-amber-500 text-white border-amber-600"
													: "bg-emerald-600 text-white border-emerald-700"
											)}>
												{historyDetails.triage_level ? historyDetails.triage_level.toUpperCase() : "GREEN"}
											</span>
										</div>
										<p className="text-xs text-neutral-500 leading-relaxed">
											How severe do your symptoms feel right now? Updating this immediately alerts your doctor on their dashboard.
										</p>
										<div className="grid grid-cols-3 gap-2 pt-1">
											<button
												type="button"
												onClick={() => handleUpdateTriageLevel("GREEN")}
												className={cn(
													"p-2 rounded-xl border text-[10px] font-bold uppercase tracking-wider transition-all text-center cursor-pointer",
													(!historyDetails.triage_level || historyDetails.triage_level.toUpperCase() === "GREEN")
														? "bg-emerald-50 border-emerald-500 text-emerald-800 ring-2 ring-emerald-500/20"
														: "bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-50"
												)}
											>
												🟢 Stable
											</button>
											<button
												type="button"
												onClick={() => handleUpdateTriageLevel("YELLOW")}
												className={cn(
													"p-2 rounded-xl border text-[10px] font-bold uppercase tracking-wider transition-all text-center cursor-pointer",
													(historyDetails.triage_level && historyDetails.triage_level.toUpperCase() === "YELLOW")
														? "bg-amber-50 border-amber-500 text-amber-900 ring-2 ring-amber-500/20"
														: "bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-50"
												)}
											>
												🟡 Urgent
											</button>
											<button
												type="button"
												onClick={() => {
													handleUpdateTriageLevel("RED");
													setShowAmbulanceModal(true);
												}}
												className={cn(
													"p-2 rounded-xl border text-[10px] font-bold uppercase tracking-wider transition-all text-center cursor-pointer",
													(historyDetails.triage_level && historyDetails.triage_level.toUpperCase() === "RED")
														? "bg-red-50 border-red-500 text-red-800 ring-2 ring-red-500/20"
														: "bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-50"
												)}
											>
												🔴 Critical
											</button>
										</div>
									</div>
								)}

								{/* Emergency Medical Dispatch Card */}
								<div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm space-y-3 text-left">
									<div className="flex items-center justify-between">
										<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 font-['Space_Grotesk']">
											Emergency Dispatch
										</h3>
										<span className="text-[9px] font-mono uppercase bg-red-50 text-red-600 px-2 py-0.5 rounded border border-red-100 font-bold">
											24/7 Response
										</span>
									</div>
									<p className="text-xs text-neutral-500 leading-relaxed">
										Need urgent medical response or transport? Request an emergency ambulance with automatic GPS location detection.
									</p>
									<button
										onClick={() => setShowAmbulanceModal(true)}
										className="w-full bg-red-600 hover:bg-red-700 text-white py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-2"
									>
										<span>🚨 Request Emergency Ambulance</span>
									</button>
								</div>

								{/* Uploaded Documents List */}
								{historyDetails.attachments && historyDetails.attachments.length > 0 && (
									<div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm">
										<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3 font-['Space_Grotesk']">
											Uploaded Documents
										</h3>
										<div className="flex flex-col gap-2">
											{historyDetails.attachments.map((file: any) => (
												<div key={file.id} className="border border-neutral-200/60 rounded-xl p-2.5 bg-neutral-50/30 flex items-center justify-between gap-2 text-[10px]">
													<span className="font-semibold text-neutral-700 truncate" title={file.original_name}>
														{file.original_name}
													</span>
													<span className="bg-neutral-200/60 rounded px-1.5 py-0.5 text-[8px] font-bold text-neutral-500 uppercase shrink-0">
														{file.type}
													</span>
												</div>
											))}
										</div>
									</div>
								)}
							</div>
						</div>
					</div>
				) : (
					/* Interview View (Single Column, Narrow Layout) */
					<div className="w-full flex flex-col gap-6 items-center">
						{/* Left Column: Voice Assistant */}
						<div className="w-full max-w-2xl flex flex-col gap-6">
							<div className="bg-white border border-neutral-200/80 rounded-2xl p-4 sm:p-6 shadow-sm w-full flex flex-col gap-6">
								{/* Assistant Box */}
								<div className="bg-neutral-50 rounded-xl p-3.5 sm:p-4 min-h-24 flex items-start gap-3">
									<span className="relative flex h-2 w-2 mt-1 shrink-0">
										<span className="absolute inline-flex h-full w-full rounded-full bg-orange-500 opacity-60 tv-pulse-dot" />
										<span className="relative inline-flex h-2 w-2 rounded-full bg-orange-500" />
									</span>
									<div className="flex-1 min-w-0">
										<div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
											<div className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest truncate min-w-0">
												{ASSISTANT_NAME}
											</div>
											<div className="flex items-center gap-1.5 shrink-0">
												<button
													onClick={() => speakText(aiQuestion, language)}
													className="text-[9px] font-bold text-blue-600 hover:text-blue-900 transition-colors px-2 py-0.5 bg-blue-100/50 hover:bg-blue-100 rounded-md flex items-center gap-1 whitespace-nowrap"
													title="Replay the AI question aloud"
												>
													🔊 Play/Replay
												</button>
												<button
													onClick={() => setVoiceEnabled(!voiceEnabled)}
													className="text-[9px] font-bold text-neutral-500 hover:text-neutral-900 transition-colors px-2 py-0.5 bg-neutral-200/50 hover:bg-neutral-200 rounded-md flex items-center gap-1 whitespace-nowrap"
												>
													{voiceEnabled ? "Voice On" : "Voice Off"}
												</button>
											</div>
										</div>
										<p className="text-sm font-semibold text-neutral-800 leading-relaxed">
											{aiQuestion}
										</p>
									</div>
								</div>

								{/* Audio Recording Controls */}
								<div className="flex flex-col items-center justify-center p-4 border border-dashed border-neutral-200 rounded-xl relative">
									{isRecording ? (
										<div className="flex flex-col items-center gap-4">
											<style>{`
												@keyframes soundwave {
													0%, 100% { height: 8px; }
													50% { height: 32px; }
												}
												.voice-bar {
													width: 4px;
													background-color: #f97316;
													border-radius: 9999px;
													animation: soundwave 1.2s ease-in-out infinite;
												}
											`}</style>
											{/* Bouncing Voice Waveform */}
											<div className="flex items-end justify-center gap-1.5 h-10 mb-2">
												<div className="voice-bar" style={{ animationDelay: "0.1s" }} />
												<div className="voice-bar" style={{ animationDelay: "0.4s" }} />
												<div className="voice-bar" style={{ animationDelay: "0.2s" }} />
												<div className="voice-bar" style={{ animationDelay: "0.6s" }} />
												<div className="voice-bar" style={{ animationDelay: "0.3s" }} />
												<div className="voice-bar" style={{ animationDelay: "0.5s" }} />
												<div className="voice-bar" style={{ animationDelay: "0.1s" }} />
											</div>
											<button
												onClick={stopRecording}
												className="relative h-20 w-20 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center text-white transition-colors"
											>
												<span className="absolute inset-0 rounded-full bg-red-500/25 animate-ping" />
												<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
													<rect x="6" y="6" width="12" height="12" rx="2" />
												</svg>
											</button>
										</div>
									) : (
										<button
											onClick={startRecording}
											disabled={isProcessing}
											className="h-20 w-20 rounded-full bg-orange-500 hover:bg-orange-600 disabled:bg-neutral-300 flex items-center justify-center text-white transition-colors"
										>
											<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
												<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z M19 10v2a7 7 0 0 1-14 0v-2 M12 19v4 M8 23h8" />
											</svg>
										</button>
									)}
									<span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider mt-3">
										{isRecording ? t.stopSpeaking : t.tapToSpeak}
									</span>
								</div>

								{/* Loading indicators */}
								{isProcessing && (
									<div className="text-[10px] text-neutral-400 font-mono text-center uppercase tracking-widest flex items-center justify-center gap-1">
										{t.processing}
										<span className="flex gap-1 items-center pl-1">
											<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_0ms]" />
											<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_200ms]" />
											<span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-[bounce_1.4s_infinite_400ms]" />
										</span>
									</div>
								)}

				{/* AI Image Request Banner — shown when AI signals [IMAGE_REQUESTED] */}
				{imageUploadRequested && !interviewImage && (
					<div className="flex items-start gap-3 bg-orange-50 border border-orange-200 rounded-xl px-3.5 py-3 text-xs">
						<span className="text-orange-500 text-lg shrink-0">📷</span>
						<div className="flex-1 min-w-0">
							<div className="font-bold text-orange-800 text-[11px] uppercase tracking-wide mb-0.5">Photo Requested</div>
							<p className="text-orange-700 leading-snug">
								The assistant is asking for a photo. Tap the camera button below to take or upload an image.
							</p>
						</div>
						<button
							type="button"
							onClick={() => setImageUploadRequested(false)}
							className="text-orange-400 hover:text-orange-700 shrink-0 text-xs p-0.5"
							aria-label="Dismiss"
						>✕</button>
					</div>
				)}

				{/* Interview Image Upload — camera button + preview */}
				<div className="flex items-center gap-2">
					{/* Hidden file input */}
					<input
						ref={interviewImageInputRef}
						type="file"
						accept="image/*"
						capture="environment"
						className="hidden"
						onChange={handleInterviewImageSelect}
					/>

					{/* Camera / image select button */}
					<button
						type="button"
						onClick={() => interviewImageInputRef.current?.click()}
						disabled={isProcessing}
						className={cn(
							"h-9 rounded-lg px-3 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors shrink-0 border",
							imageUploadRequested && !interviewImage
								? "bg-orange-500 text-white border-orange-600 hover:bg-orange-600 animate-pulse"
								: interviewImage
								? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100"
								: "bg-neutral-50 text-neutral-500 border-neutral-200 hover:bg-neutral-100"
						)}
						title="Upload an image for the AI to analyse"
					>
						<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
							<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
							<circle cx="12" cy="13" r="4" />
						</svg>
						<span className="hidden sm:inline">{interviewImage ? "Change Photo" : "Add Photo"}</span>
					</button>

					{/* Image preview thumbnail with clear button */}
					{interviewImage && interviewImagePreview && (
						<div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1">
							{/* eslint-disable-next-line @next/next/no-img-element */}
							<img
								src={interviewImagePreview}
								alt="Selected"
								className="h-7 w-7 rounded object-cover border border-emerald-300 shrink-0"
							/>
							<span className="text-[10px] text-emerald-700 font-bold truncate max-w-[100px]" title={interviewImage.name}>
								{interviewImage.name}
							</span>
							<button
								type="button"
								onClick={clearInterviewImage}
								className="text-emerald-500 hover:text-red-600 transition-colors shrink-0 text-xs"
								aria-label="Remove image"
							>✕</button>
						</div>
					)}

					{/* "Will be sent with next answer" hint */}
					{interviewImage && (
						<span className="text-[9px] text-emerald-600 font-bold uppercase tracking-wider hidden sm:inline">
							Will be sent with your next answer
						</span>
					)}
				</div>

				{/* Text input fallback */}
				<div className="flex items-center gap-2 border-t border-neutral-100 pt-4">
					<input
						type="text"
						value={patientAnswerText}
						onChange={(e) => setPatientAnswerText(e.target.value)}
						placeholder="Or type your response..."
						className="flex-1 h-9 rounded-lg border border-neutral-200 px-3.5 text-xs focus:border-neutral-900 focus:outline-none bg-white min-w-0"
						disabled={isProcessing}
					/>
					<button
						onClick={() => submitAnswer(undefined, patientAnswerText)}
						disabled={isProcessing || !patientAnswerText.trim()}
						className="h-9 rounded-lg bg-neutral-950 text-white px-4 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-800 disabled:bg-neutral-300 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors shrink-0"
						aria-label={t.submit}
					>
						<span className="hidden sm:inline">{t.submit}</span>
						<span className="sm:hidden">Send</span>
						<svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
							<path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
						</svg>
					</button>
				</div>

								{/* Conversation History */}
								{chatHistory.length > 0 && (
									<div className="border-t border-neutral-100 pt-4 text-left">
										<h4 className="text-xs font-bold text-neutral-600 font-['Space_Grotesk'] mb-3">
											Checkup Chat History
										</h4>
										<div className="flex flex-col gap-3 max-h-60 overflow-y-auto pr-2">
											{chatHistory.map((msg, idx) => (
												<div
													key={idx}
													className={cn(
														"p-3 rounded-xl max-w-[85%] text-xs leading-relaxed",
														msg.role === "user"
															? "bg-neutral-100 self-end text-neutral-800 ml-auto"
															: "bg-orange-50/50 self-start text-neutral-900 border-l-2 border-orange-400"
													)}
												>
													<div className="text-[9px] font-mono text-neutral-400 uppercase mb-1">
														{msg.role === "user" ? "You" : ASSISTANT_NAME}
													</div>
													<p>{msg.content}</p>
												</div>
											))}
										</div>
									</div>
								)}

								{/* Patient Details Form */}
								{historyId && (
									<form onSubmit={handleSaveProfile} className="border-t border-neutral-100 pt-4 space-y-3">
										<h4 className="text-xs font-bold text-neutral-600 font-['Space_Grotesk']">
											Patient Details (Optional)
										</h4>
										<p className="text-[10px] text-neutral-400 leading-normal">
											Provide your Name and Aadhaar ID to help the doctor link your history correctly.
										</p>

										{profileSaveSuccess && (
											<div className="text-[10px] text-emerald-600 font-bold font-mono">
												Profile details saved successfully!
											</div>
										)}

										<div className="grid grid-cols-1 md:grid-cols-2 gap-3">
											<div>
												<label className="block text-[9px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
													Full Name
												</label>
												<input
													type="text"
													required
													value={patientNameInput}
													onChange={(e) => setPatientNameInput(e.target.value)}
													placeholder="e.g. Rajesh Kumar"
													className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-xs focus:border-neutral-900 focus:outline-none"
												/>
											</div>
											<div>
												<label className="block text-[9px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
													Aadhaar ID
												</label>
												<input
													type="text"
													value={aadhaarInput}
													onChange={(e) => setAadhaarInput(e.target.value.replace(/\D/g, "").slice(0, 12))}
													placeholder="12-digit number"
													className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-xs focus:border-neutral-900 focus:outline-none"
												/>
											</div>
										</div>

										<button
											type="submit"
											disabled={savingProfile || !patientNameInput.trim()}
											className="rounded-lg bg-neutral-950 text-white px-4 py-2 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-800 disabled:bg-neutral-300"
										>
											{savingProfile ? "Saving..." : "Save Patient Profile"}
										</button>
									</form>
								)}

								{/* File upload (Only for new patients, existing patients use the dashboard tab to upload files) */}
								{historyId && !isExistingHistory && (
									<div className="border-t border-neutral-100 pt-4 space-y-3 text-left">
										<h4 className="text-xs font-bold text-neutral-600 font-['Space_Grotesk']">
											Upload X-Rays, CT Scans & Diagnostic Reports
										</h4>
										<p className="text-[10px] text-neutral-400 leading-normal">
											Directly share image files (photos of scans or prescriptions) or PDFs of reports with your doctor.
										</p>
										<div className="flex flex-col gap-3">
											<div className="flex items-center gap-3">
												<label className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-50">
													<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
														<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M17 8l-5-5-5 5 M12 3v12" />
													</svg>
													Select File / Photo
													<input
														type="file"
														accept="image/*,application/pdf"
														onChange={handleFileSelect}
														className="hidden"
													/>
												</label>
												{uploading && <span className="text-[10px] text-neutral-400 font-mono tv-pulse-dot">Uploading...</span>}
												{uploadSuccess && <span className="text-[10px] text-emerald-500 font-bold font-mono">Uploaded successfully!</span>}
											</div>

											{/* Pre-upload Title and Type Form */}
											{selectedFile && (
												<form onSubmit={handleActualUpload} className="bg-neutral-50/70 border border-neutral-200/80 rounded-xl p-3 space-y-3 max-w-md">
													<div className="text-[10px] font-bold text-neutral-600 truncate flex items-center gap-1.5">
														<span className="bg-neutral-200 text-neutral-700 px-1.5 py-0.5 rounded text-[8px]">Selected File</span>
														<span className="font-mono">{selectedFile.name}</span>
													</div>
													<div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
														<div>
															<label className="block text-[9px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
																Document Title *
															</label>
															<input
																type="text"
																required
																value={uploadTitle}
																onChange={(e) => setUploadTitle(e.target.value)}
																placeholder="e.g. Chest X-Ray Left Side"
																className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-xs bg-white focus:border-neutral-900 focus:outline-none"
															/>
														</div>
														<div>
															<label className="block text-[9px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
																Document Type
															</label>
															<select
																value={uploadType}
																onChange={(e) => setUploadType(e.target.value)}
																className="w-full rounded-lg border border-neutral-200 px-2 py-1.5 text-xs bg-white focus:border-neutral-900 focus:outline-none font-medium"
															>
																<option value="x-ray">X-Ray</option>
																<option value="ct-scan">CT Scan</option>
																<option value="prescription">Prescription</option>
																<option value="report">Lab Report</option>
																<option value="other">Other</option>
															</select>
														</div>
													</div>
													<div className="flex items-center gap-2 pt-1">
														<button
															type="submit"
															disabled={uploading || !uploadTitle.trim()}
															className="rounded-lg bg-orange-500 text-white px-3.5 py-1.5 text-[9px] font-bold uppercase tracking-wider hover:bg-orange-600 disabled:bg-neutral-300"
														>
															{uploading ? "Uploading..." : "Confirm Upload"}
														</button>
														<button
															type="button"
															onClick={() => {
																setSelectedFile(null);
																setUploadTitle("");
															}}
															className="rounded-lg border border-neutral-200 bg-white text-neutral-600 px-3.5 py-1.5 text-[9px] font-bold uppercase tracking-wider hover:bg-neutral-50"
														>
															Cancel
														</button>
													</div>
												</form>
											)}
										</div>

										{/* List of uploaded files */}
										{historyDetails?.attachments && historyDetails.attachments.length > 0 && (
											<div className="mt-3 space-y-2 pt-2 border-t border-neutral-50">
												<div className="text-[9px] font-bold text-neutral-400 uppercase tracking-wider">Uploaded Documents:</div>
												<div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
													{historyDetails.attachments.map((file: any) => (
														<div key={file.id} className="border border-neutral-200/60 rounded-xl p-2.5 bg-neutral-50/30 flex items-center justify-between gap-2 text-[10px]">
															<span className="font-semibold text-neutral-700 truncate" title={file.original_name}>
																{file.original_name}
															</span>
															<span className="bg-neutral-200/60 rounded px-1.5 py-0.5 text-[8px] font-bold text-neutral-500 uppercase shrink-0">
																{file.type}
															</span>
														</div>
													))}
												</div>
											</div>
										)}
									</div>
								)}
							</div>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
