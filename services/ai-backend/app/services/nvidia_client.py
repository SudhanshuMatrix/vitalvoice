import json
import logging
import httpx
from app.config import settings

logger = logging.getLogger("truevoice.nvidia")

NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1"
NVIDIA_MODEL = "meta/llama-3.1-70b-instruct"

_FALLBACK_QUESTIONS = {
    "en": "Can you tell me more about your symptoms?",
    "hi": "kya aap mujhe apne lakshano ke baare mein aur bata sakte hain?",
    "pa": "ki tusi mainu apne lakchhanan baare hor dass sakte ho?",
}


def generate_next_question(context_messages: list, language: str = "en") -> str:
    """Generate next adaptive pre-screening question via NVIDIA NIM (Llama-3.1-70B)."""
    api_key = settings.nvidia_api_key.get_secret_value()
    if not api_key or api_key.startswith("nvapi-mock"):
        logger.warning("[NVIDIA] API key not configured - returning fallback question.")
        return _FALLBACK_QUESTIONS.get(language, _FALLBACK_QUESTIONS["en"])

    system_prompt = (
        "You are an empathetic, clinical AI pre-screening assistant. "
        "Your goal is to gather a clear clinical history from the patient about their symptoms. "
        "Ask one short, adaptive follow-up question at a time. "
        "Do NOT use form-like or static scripts. "
        "If the patient already mentioned a detail, do NOT ask about it again. "
        "Ask about other relevant symptoms (fever, breathing, pain) or severity. "
        "Respond ONLY in the requested language. "
        "The requested response language is: " + language + "."
    )

    messages = [{"role": "system", "content": system_prompt}] + context_messages

    headers = {
        "Authorization": "Bearer " + api_key,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    payload = {
        "model": NVIDIA_MODEL,
        "messages": messages,
        "temperature": 0.4,
        "max_tokens": 150,
        "stream": False,
    }

    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                NVIDIA_BASE_URL + "/chat/completions",
                headers=headers,
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
            question = data["choices"][0]["message"]["content"].strip()
            logger.info("[NVIDIA] Question generated OK (%d chars).", len(question))
            return question
    except httpx.HTTPStatusError as e:
        logger.error("[NVIDIA] HTTP error %d: %s", e.response.status_code, e.response.text)
    except Exception as e:
        logger.error("[NVIDIA] Question generation failed: %s", str(e))

    return _FALLBACK_QUESTIONS.get(language, _FALLBACK_QUESTIONS["en"])


def summarize_history(events_text: str) -> str:
    """Summarize patient pre-screening history using NVIDIA NIM Llama-3.1-70B model."""
    api_key = settings.nvidia_api_key.get_secret_value()
    if not api_key or api_key.startswith("nvapi-mock"):
        logger.warning("[NVIDIA] API key not configured - returning empty for summarization.")
        raise ValueError("NVIDIA API key not configured")

    system_prompt = (
        "You are an expert clinical summarizer. Summarize the patient pre-screening events "
        "and dialogue history into a professional, concise clinical summary. "
        "Highlight chief complaints, severity, timeline, and observations. Do not make diagnostic claims."
    )

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"Here is the history to summarize:\n{events_text}"}
    ]

    headers = {
        "Authorization": "Bearer " + api_key,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    payload = {
        "model": NVIDIA_MODEL,
        "messages": messages,
        "temperature": 0.3,
        "max_tokens": 500,
        "stream": False,
    }

    with httpx.Client(timeout=20.0) as client:
        resp = client.post(
            NVIDIA_BASE_URL + "/chat/completions",
            headers=headers,
            json=payload,
        )
        resp.raise_for_status()
        data = resp.json()
        summary = data["choices"][0]["message"]["content"].strip()
        logger.info("[NVIDIA] Summary generated successfully (%d chars).", len(summary))
        return summary

