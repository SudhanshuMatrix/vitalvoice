import json
import logging
from groq import Groq
from app.config import settings

logger = logging.getLogger("truevoice.groq")

class GroqClient:
	def __init__(self):
		self._client = Groq(api_key=settings.groq_api_key.get_secret_value())

	def transcribe_audio(self, audio_data: bytes, filename: str = "audio.wav", language: str = "en") -> str:
		"""Transcribe raw audio bytes using Groq Whisper model."""
		try:
			# Groq transcription API requires a file-like object with a name
			# Using a tuple (filename, file_bytes) or an io.BytesIO
			files = {
				"file": (filename, audio_data, "audio/wav")
			}
			resp = self._client.audio.transcriptions.create(
				file=(filename, audio_data),
				model="whisper-large-v3",
				language=language,
				response_format="json"
			)
			return resp.text
		except Exception as e:
			logger.error("Groq Whisper transcription failed: %v", e)
			raise e

	def generate_next_question(self, context_messages: list[dict], language: str = "en") -> str:
		"""Generate the next adaptive question in the patient's language."""
		system_prompt = (
			"You are an empathetic, clinical AI pre-screening assistant. Your goal is to gather a clear clinical history "
			"from the patient regarding their symptoms. Ask one adaptive question at a time. Do not use form-like or static scripts. "
			"If the patient has already provided information (e.g. they stated how long they had a cough), DO NOT ask them again "
			"about that detail. Ask about other relevant symptoms (e.g. fever, breathing issues, pain) or severity. "
			"Crucially, you must respond ONLY in the requested language (either Hindi, Punjabi, or English). "
			f"The requested response language is: {language}."
		)

		messages = [{"role": "system", "content": system_prompt}] + context_messages

		try:
			resp = self._client.chat.completions.create(
				model="llama-3.3-70b-versatile",
				messages=messages,
				temperature=0.4,
				max_tokens=150
			)
			return resp.choices[0].message.content.strip()
		except Exception as e:
			logger.error("Groq LLM question generation failed: %v", e)
			# Fallback questions based on language
			fallbacks = {
				"hi": "क्या आप मुझे अपने लक्षणों के बारे में और बता सकते हैं?",
				"pa": "ਕੀ ਤੁਸੀਂ ਮੈਨੂੰ ਆਪਣੇ ਲੱਛਣਾਂ ਬਾਰੇ ਹੋਰ ਦੱਸ ਸਕਦੇ ਹੋ?",
				"en": "Can you tell me more about your symptoms?"
			}
			return fallbacks.get(language, fallbacks["en"])

	def extract_symptoms(self, full_transcript: str) -> dict:
		"""Extract structured symptoms, severity, temperature, and condition category."""
		system_prompt = (
			"You are a clinical information extraction assistant. Read the patient's transcript and extract "
			"structured symptoms. Return a valid JSON object with the following keys:\n"
			"- condition_category: a general descriptive category (e.g., 'Fever', 'Thyroid', 'Knee', 'Respiratory')\n"
			"- symptoms: an array of objects, each containing:\n"
			"  - name: string (e.g., 'cough', 'joint pain')\n"
			"  - severity: integer from 1 to 10 (or null if not mentioned)\n"
			"  - trend: 'worsening', 'improving', or 'stable' (or null if not mentioned)\n"
			"- temperature: numeric value in Celsius (or null if not mentioned)\n"
			"Ensure the response is strictly JSON. Do not write any preamble, explanation, or conversational filler."
		)

		try:
			resp = self._client.chat.completions.create(
				model="llama-3.1-8b-instant", # Fast model for extraction
				messages=[
					{"role": "system", "content": system_prompt},
					{"role": "user", "content": f"Transcript:\n{full_transcript}"}
				],
				temperature=0.1,
				response_format={"type": "json_object"}
			)
			content = resp.choices[0].message.content.strip()
			return json.loads(content)
		except Exception as e:
			logger.error("Structured symptom extraction failed: %v", e)
			return {
				"condition_category": "General Checkup",
				"symptoms": [],
				"temperature": None
			}

	def generate_clinical_report(self, timeline_events: list[dict], conversation_messages: list[dict]) -> str:
		"""Generate a concise clinical report summary from the timeline and messages."""
		system_prompt = (
			"You are a senior clinical documentation analyst. Synthesize the provided patient pre-screening data "
			"into a highly professional, concise clinical report. Focus on mapping symptom progression, reported "
			"measurements (like temperature), and voice observations. Use a clinical register (British English).\n"
			"Sections to include:\n"
			"1. Patient Summary\n"
			"2. Main Symptoms & Severity\n"
			"3. Clinical Timeline (ordered events)\n"
			"4. Vocal & Affect Observations\n"
			"5. AI Executive Summary\n"
			"Keep it concise, actionable, and formatted in clean Markdown. Do not include independent diagnostic claims; "
			"focus strictly on summarizing the reported data."
		)

		user_content = f"Timeline Events:\n{json.dumps(timeline_events)}\n\nConversation History:\n{json.dumps(conversation_messages)}"

		try:
			resp = self._client.chat.completions.create(
				model="llama-3.3-70b-versatile",
				messages=[
					{"role": "system", "content": system_prompt},
					{"role": "user", "content": user_content}
				],
				temperature=0.3,
				max_tokens=600
			)
			return resp.choices[0].message.content.strip()
		except Exception as e:
			logger.error("Clinical report generation failed: %v", e)
			return "Failed to generate AI clinical report. Please review the patient's timeline details directly."
