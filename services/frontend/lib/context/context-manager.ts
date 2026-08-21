import { BACKEND_HTTP } from "@/lib/types";

export interface PatientProfile {
	name: string;
	aadhaarId?: string;
}

export interface PreparedPatientContext {
	patientProfile: PatientProfile;
	summary?: string;
	activePrescriptions: any[];
	importantFacts: string[];
	unresolvedIssues: string[];
	recentEvents: any[];
	relevantMedia: any[];
	relevantAudioInsights?: string[];
	contextVersion: number;
	generatedAt: string;
}

class ContextManager {
	private contextVersion = 0;

	public getVersion(): number {
		return this.contextVersion;
	}

	public incrementVersion(): number {
		this.contextVersion++;
		return this.contextVersion;
	}

	/**
	 * Simple token estimator (character/word-based approximation).
	 */
	public estimateTokens(text: string): number {
		if (!text) return 0;
		// A common rule of thumb is 1 token ≈ 4 characters or 0.75 words.
		// Let's use characters / 4 for standard safety, plus word length buffer.
		return Math.round(text.length / 3.8);
	}

	/**
	 * Compile full history into a compact PreparedPatientContext structure.
	 */
	public async generatePreparedContext(historyId: string, patientToken?: string): Promise<PreparedPatientContext> {
		const tokenQuery = patientToken ? `?patient_token=${patientToken}` : "";
		const resp = await fetch(`${BACKEND_HTTP}/api/histories/${historyId}${tokenQuery}`);
		if (!resp.ok) {
			throw new Error(`Failed to fetch history context: ${resp.statusText}`);
		}
		const data = await resp.json();

		// Compile patient profile
		const patientProfile: PatientProfile = {
			name: data.patient_name || "Unknown Patient",
			aadhaarId: data.aadhaar_hash || undefined,
		};

		// Collect prescriptions
		const activePrescriptions: any[] = [];
		if (data.prescriptions) {
			data.prescriptions.forEach((presc: any) => {
				if (presc.items) {
					presc.items.forEach((item: any) => {
						activePrescriptions.push({
							id: presc.id,
							status: presc.status,
							created_at: presc.created_at,
							...item
						});
					});
				}
			});
		}

		// Collect attachments (media)
		const relevantMedia = (data.attachments || []).map((att: any) => ({
			id: att.id,
			type: att.type,
			name: att.original_name,
			uploadedAt: att.uploaded_at,
		}));

		// Extract recent raw events & summarize voice insights
		const recentEvents: any[] = [];
		const relevantAudioInsights: string[] = [];

		if (data.timeline) {
			data.timeline.forEach((evt: any) => {
				recentEvents.push({
					type: "timeline_event",
					timestamp: evt.timestamp,
					transcript: evt.transcript,
					symptom: evt.symptom || undefined,
					severity: evt.severity || undefined,
					temperature: evt.temperature || undefined,
				});

				// Summarize audio features rather than dumping raw numbers
				if (evt.voice_signal) {
					const signal = evt.voice_signal;
					const pitchText = signal.pitch > 0 ? `, pitch around ${Math.round(signal.pitch)}Hz` : "";
					const rateText = signal.speaking_rate > 0 ? `, speaking rate of ${Math.round(signal.speaking_rate)} syllables/min` : "";
					
					relevantAudioInsights.push(
						`Voice cue at ${new Date(evt.timestamp).toLocaleTimeString()}: ` +
						`Energy ${signal.energy.toFixed(2)}${pitchText}${rateText}. Pause ratio: ${(signal.pause_ratio * 100).toFixed(0)}%.`
					);
				}
			});
		}

		// Add messages
		if (data.messages) {
			data.messages.forEach((msg: any) => {
				recentEvents.push({
					type: "message",
					role: msg.role,
					content: msg.content,
					createdAt: msg.created_at,
				});
			});
		}

		// Check context size and trigger summarization if necessary
		let summary = data.report || undefined;
		const totalEstimatedText = JSON.stringify(recentEvents) + (summary || "");
		const estimatedTokens = this.estimateTokens(totalEstimatedText);

		// Trigger summarization if estimated context is too large (> 3500 tokens)
		const TOKEN_THRESHOLD = 3500;
		if (estimatedTokens > TOKEN_THRESHOLD) {
			console.log(`[ContextManager] Context size (${estimatedTokens} tokens) exceeds threshold. Triggering summarization...`);
			try {
				const sumRes = await this.triggerSummarization(historyId, recentEvents);
				if (sumRes) {
					summary = sumRes;
				}
			} catch (err) {
				console.error("[ContextManager] Summarization failed, preserving raw events", err);
			}
		}

		return {
			patientProfile,
			summary,
			activePrescriptions,
			importantFacts: [], // Can be populated by summarization later
			unresolvedIssues: [],
			recentEvents: recentEvents.slice(-20), // Keep only recent 20 raw events to stay under bounds
			relevantMedia,
			relevantAudioInsights: relevantAudioInsights.slice(-10), // Limit audio insights
			contextVersion: this.contextVersion,
			generatedAt: new Date().toISOString(),
		};
	}

	/**
	 * Calls server-side summarizer endpoint.
	 */
	public async triggerSummarization(historyId: string, events: any[]): Promise<string | null> {
		try {
			// Call FastAPI endpoint for NVIDIA Llama / Groq summarization
			const res = await fetch(`${BACKEND_HTTP}/api/summary/${historyId}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ events }),
			});
			if (res.ok) {
				const data = await res.json();
				return data.summary || null;
			}
		} catch (err) {
			console.error("[ContextManager] Error triggering summarization API", err);
		}
		return null;
	}

	/**
	 * Saves a single context event and notifies local real-time hub.
	 */
	public async saveEvent(historyId: string, event: { role: string; content: string }) {
		const res = await fetch(`${BACKEND_HTTP}/api/histories/${historyId}/messages`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(event),
		});
		if (!res.ok) {
			throw new Error(`Failed to save event to database: ${res.statusText}`);
		}
		this.incrementVersion();
		return true;
	}
}

export const contextManager = new ContextManager();
