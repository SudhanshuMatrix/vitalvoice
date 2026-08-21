"use client";

import React, { useState } from "react";
import Link from "next/link";
import { DotPattern } from "@/components/ui/dot-pattern";
import { usePatientContext } from "@/hooks/usePatientContext";
import VoiceChat from "@/components/VoiceChat";
import { cn } from "@/lib/utils";

export default function PatientAiPage() {
	const [inputRoomId, setInputRoomId] = useState("");
	const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
	const [patientToken, setPatientToken] = useState<string | undefined>(undefined);
	const [language, setLanguage] = useState<string>("en");

	// Load shared context synced via WS and Go db
	const { context, loading, error, reloadContext } = usePatientContext(activeRoomId, patientToken);

	const handleConnect = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!inputRoomId.trim()) return;
		
		// Find or initialize patient token for authorization
		// Standard: retrieve from localStorage or initialize new token
		let storedToken = localStorage.getItem(`tv_token_${inputRoomId}`);
		if (!storedToken) {
			// Create a new health history session for this room if none exists
			try {
				const check = await fetch(`/api/rooms/${encodeURIComponent(inputRoomId)}`);
				if (check.ok) {
					// Initialize new history for this consult room
					const initRes = await fetch("/api/histories", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({
							doctor_id: "",
							condition_category: "AI Pre-screening",
							patient_name: "Voice Patient",
						}),
					});
					if (initRes.ok) {
						const hData = await initRes.json();
						storedToken = hData.patient_token;
						localStorage.setItem(`tv_token_${inputRoomId}`, hData.patient_token);
					}
				}
			} catch (err) {
				console.error("Failed to initialize patient history session", err);
			}
		}

		setPatientToken(storedToken || undefined);
		setActiveRoomId(inputRoomId.trim());
	};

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

			{/* Header */}
			<header className="relative z-40 border-b border-neutral-100 bg-white/80 backdrop-blur-sm px-6 py-4 flex items-center justify-between">
				<div className="flex items-center gap-2 font-['Space_Grotesk'] text-sm font-bold tracking-tight">
					<span className="relative inline-block h-2 w-2 rounded-full bg-orange-500">
						<span className="absolute inset-0 rounded-full bg-orange-500 tv-pulse-dot" />
					</span>
					<span className="text-orange-500">TRUE</span>
					<span className="text-neutral-900 -ml-2">VOICE</span>
				</div>
				<div className="flex items-center gap-4">
					<span className="text-[10px] font-mono uppercase tracking-widest text-neutral-400">
						Patient AI Companion
					</span>
					<select
						value={language}
						onChange={(e) => setLanguage(e.target.value)}
						className="bg-neutral-50 border border-neutral-200 rounded-md px-2 py-1 text-xs font-semibold text-neutral-700 focus:outline-none focus:ring-1 focus:ring-orange-500"
					>
						<option value="en">English (EN)</option>
						<option value="hi">हिंदी (Hindi)</option>
						<option value="pa">ਪੰਜਾਬੀ (Punjabi)</option>
						<option value="bn">বাংলা (Bengali)</option>
						<option value="te">తెలుగు (Telugu)</option>
						<option value="mr">मराठी (Marathi)</option>
						<option value="ta">தமிழ் (Tamil)</option>
						<option value="ur">اردو (Urdu)</option>
						<option value="gu">ગુજરાતી (Gujarati)</option>
						<option value="kn">ಕನ್ನಡ (Kannada)</option>
						<option value="or">ଓଡ଼ିଆ (Odia)</option>
						<option value="ml">മലയാളം (Malayalam)</option>
						<option value="as">অসমীয়া (Assamese)</option>
					</select>
				</div>
			</header>

			{/* Main Grid Layout */}
			<main className="flex-1 flex flex-col items-center justify-center p-6 relative z-10 max-w-4xl w-full mx-auto">
				{!activeRoomId ? (
					/* Connect Lobby Screen */
					<div className="bg-white border border-neutral-200/80 rounded-2xl p-8 shadow-sm text-center max-w-md w-full">
						<h2 className="text-2xl font-bold font-['Space_Grotesk'] text-neutral-900 mb-2">
							Connect to AI Assistant
						</h2>
						<p className="text-xs text-neutral-500 leading-relaxed mb-6">
							Enter the 4-digit room code provided by your clinic to start your pre-screening consult.
						</p>
						<form onSubmit={handleConnect} className="flex flex-col gap-3">
							<input
								type="text"
								maxLength={4}
								placeholder="e.g. 4829"
								value={inputRoomId}
								onChange={(e) => setInputRoomId(e.target.value.replace(/\D/g, ""))}
								className="w-full text-center tracking-[0.4em] font-mono text-xl rounded-lg border border-neutral-200 px-3 py-3 focus:border-neutral-900 focus:outline-none"
							/>
							<button
								type="submit"
								disabled={inputRoomId.length !== 4}
								className="rounded-lg bg-neutral-950 text-white px-8 py-3.5 text-xs font-bold uppercase tracking-widest hover:bg-neutral-800 disabled:bg-neutral-200 disabled:text-neutral-400 transition-all"
							>
								Join Consult Room
							</button>
						</form>
					</div>
				) : (
					/* Active Dashboard */
					<div className="w-full grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
						{/* Left Column: Voice Assistant */}
						<div className="md:col-span-2 flex flex-col gap-6">
							<section className="bg-neutral-50 rounded-2xl p-5 border border-neutral-100 flex flex-col gap-3">
								<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
									AI Voice Interaction
								</h3>
								<VoiceChat
									mode="patient"
									roomId={activeRoomId}
									patientToken={patientToken}
									onTranscript={() => reloadContext()}
									language={language}
								/>
							</section>

							{/* Transcript timeline */}
							<section className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm min-h-[300px] flex flex-col">
								<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-4">
									Timeline log
								</h3>
								<div className="flex-1 flex flex-col gap-4 overflow-y-auto max-h-[400px] pr-2">
									{loading && <p className="text-xs text-neutral-400">Loading context timeline...</p>}
									{error && <p className="text-xs text-red-500">{error}</p>}
									{context?.recentEvents.length === 0 ? (
										<p className="text-xs text-neutral-400 italic my-auto text-center">
											No pre-screening logs recorded yet. Activate the voice assistant to speak.
										</p>
									) : (
										context?.recentEvents.map((evt, idx) => (
											<div
												key={idx}
												className={cn(
													"p-3 rounded-xl max-w-[85%] text-xs leading-relaxed",
													evt.type === "message" && evt.role === "user"
														? "bg-neutral-100 self-end text-neutral-800"
														: "bg-orange-50/50 self-start text-neutral-900 border-l-2 border-orange-400"
												)}
											>
												<div className="text-[9px] font-mono text-neutral-400 uppercase mb-1">
													{evt.type === "message" ? evt.role : "Prescreen event"}
												</div>
												<p>{evt.content || evt.transcript}</p>
												{evt.symptom && (
													<span className="inline-block mt-2 px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 font-semibold text-[9px]">
														{evt.symptom} (severity: {evt.severity}/10)
													</span>
												)}
											</div>
										))
									)}
								</div>
							</section>
						</div>

						{/* Right Column: Prescriptions & Summaries */}
						<div className="flex flex-col gap-6">
							{/* Active Prescriptions */}
							<section className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm">
								<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-4">
									Active Prescriptions
								</h3>
								<div className="flex flex-col gap-3">
									{context?.activePrescriptions.length === 0 ? (
										<p className="text-xs text-neutral-400 italic">No active prescriptions.</p>
									) : (
										context?.activePrescriptions.map((p, idx) => (
											<div key={idx} className="p-3 bg-neutral-50 rounded-xl border border-neutral-100/60 text-xs">
												<div className="font-bold text-neutral-800">{p.medicine_name}</div>
												<div className="text-[10px] text-neutral-500 mt-1">
													{p.dose} · {p.frequency} · {p.duration}
												</div>
											</div>
										))
									)}
								</div>
							</section>

							{/* Summary insights */}
							{context?.summary && (
								<section className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-sm text-xs leading-relaxed">
									<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-3">
										Clinical Summary
									</h3>
									<p className="text-neutral-600 font-mono whitespace-pre-wrap">{context.summary}</p>
								</section>
							)}
						</div>
					</div>
				)}
			</main>
		</div>
	);
}
