export type AICapability = "live_voice" | "chat" | "summarization" | "audio_analysis";
export type AIProvider = "gemini" | "groq" | "nvidia" | "huggingface";

interface ProviderHealth {
	consecutiveFailures: number;
	lastFailureTime: number;
	unhealthy: boolean;
}

class AIProviderRouter {
	private healthMap: Record<AIProvider, ProviderHealth> = {
		gemini: { consecutiveFailures: 0, lastFailureTime: 0, unhealthy: false },
		groq: { consecutiveFailures: 0, lastFailureTime: 0, unhealthy: false },
		nvidia: { consecutiveFailures: 0, lastFailureTime: 0, unhealthy: false },
		huggingface: { consecutiveFailures: 0, lastFailureTime: 0, unhealthy: false },
	};

	private COOLDOWN_MS = 30000; // 30 seconds cooldown for unhealthy providers
	private FAILURE_THRESHOLD = 3;

	/**
	 * Checks if a provider is currently considered healthy.
	 */
	public isHealthy(provider: AIProvider): boolean {
		const health = this.healthMap[provider];
		if (!health.unhealthy) return true;

		// Check if cooldown has expired
		if (Date.now() - health.lastFailureTime > this.COOLDOWN_MS) {
			console.log(`[AIProviderRouter] Cooldown expired for ${provider}. Resetting health.`);
			this.resetHealth(provider);
			return true;
		}

		return false;
	}

	/**
	 * Record a successful call on a provider.
	 */
	public recordSuccess(provider: AIProvider) {
		const health = this.healthMap[provider];
		health.consecutiveFailures = 0;
		health.unhealthy = false;
	}

	/**
	 * Record a failure on a provider.
	 */
	public recordFailure(provider: AIProvider, error: any) {
		if (!this.shouldFallback(error)) {
			console.log(`[AIProviderRouter] Ignoring non-retryable error for ${provider}`);
			return;
		}

		const health = this.healthMap[provider];
		health.consecutiveFailures++;
		health.lastFailureTime = Date.now();

		if (health.consecutiveFailures >= this.FAILURE_THRESHOLD) {
			health.unhealthy = true;
			console.warn(`[AIProviderRouter] Provider ${provider} marked as UNHEALTHY due to consecutive failures.`);
		}
	}

	/**
	 * Normalize errors to check if they are fallback-eligible (rate limits, outages, timeouts).
	 */
	public shouldFallback(error: any): boolean {
		if (!error) return false;

		const status = error.status || error.statusCode;
		const message = (error.message || String(error)).toLowerCase();

		// Do not fallback on validation/programming/auth errors
		if (status === 400 || status === 401 || status === 403 || status === 422) {
			return false;
		}

		// Fallback for timeout, rate limits, 5xx server errors
		if (
			status === 429 ||
			(status >= 500 && status < 600) ||
			message.includes("timeout") ||
			message.includes("rate limit") ||
			message.includes("quota") ||
			message.includes("network error") ||
			message.includes("failed to fetch")
		) {
			return true;
		}

		return false;
	}

	private resetHealth(provider: AIProvider) {
		this.healthMap[provider] = {
			consecutiveFailures: 0,
			lastFailureTime: 0,
			unhealthy: false,
		};
	}

	/**
	 * Get the active provider for a given capability.
	 */
	public getProviderFor(capability: AICapability): AIProvider {
		switch (capability) {
			case "live_voice":
				// Gemini Live is primary. No direct voice fallback, UI should fallback to text chat
				return "gemini";

			case "chat":
				if (this.isHealthy("gemini")) {
					return "gemini";
				}
				console.log("[AIProviderRouter] Gemini chat unhealthy, routing to Groq fallback.");
				return "groq";

			case "summarization":
				if (this.isHealthy("nvidia")) {
					return "nvidia";
				}
				console.log("[AIProviderRouter] NVIDIA summarization unhealthy, routing to Groq fallback.");
				return "groq";

			case "audio_analysis":
				return "huggingface";

			default:
				return "gemini";
		}
	}
}

export const providerRouter = new AIProviderRouter();
