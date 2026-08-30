import json
import logging
from groq import Groq
from app.config import settings

logger = logging.getLogger("truevoice.groq")

# Detailed high-fidelity translations of the default fallback question in 12+ languages
_FALLBACK_QUESTIONS = {
    "en": "Can you tell me more about your symptoms?",
    "hi": "क्या आप मुझे अपने लक्षणों के बारे में और बता सकते हैं?",
    "pa": "ਕੀ ਤੁਸੀਂ ਮੈਨੂੰ ਆਪਣੇ ਲੱਛਣਾਂ ਬਾਰੇ ਹੋਰ ਦੱਸ ਸਕਦੇ ਹੋ?",
    "bn": "আপনি কি আপনার লক্ষণগুলি সম্পর্কে আমাকে আরও কিছু বলতে পারেন?",
    "te": "మీ లక్షణాల గురించి నాకు కొంచెం వివరంగా చెప్పగలరా?",
    "mr": "तुम्ही मला तुमच्या लक्षणांबद्दल अधिक सांगू शकता का?",
    "ta": "உங்கள் அறிகுறிகளைப் பற்றி மேலும் சில விவரங்களைக் கூற முடியுமா?",
    "ur": "کیا آپ مجھے اپنے علامات के बारे में अधिक बता सकते हैं?",
    "gu": "શું તમે મને તમારા લક્ષણો વિશે વધુ જણાવી શકો છો?",
    "kn": "ನಿಮ್ಮ ರೋಗಲಕ್ಷಣಗಳ ಬಗ್ಗೆ ನನಗೆ ಇನ್ನೂ ಹೆಚ್ಚಿನ ಮಾಹಿತಿ ನೀಡಬಹುದೇ?",
    "or": "ଆପଣ ଆପଣଙ୍କର ଲକ୍ଷଣ ବିଷୟରେ ମତେ ଆଉ କିଛି କହିପାରିବେ କି?",
    "ml": "നിങ്ങളുടെ ലക്ഷണങ്ങളെക്കുറിച്ച് കൂടുതൽ പറയാമോ?",
    "as": "আপোনাৰ লক্ষণসমূহৰ বিষয়ে মোক অলপ বহলাই ক’ব পাৰিবনে?"
}


# Sequential high-fidelity questions to gather clinical info step-by-step when API fails
_FALLBACK_QUESTIONS_SEQUENTIAL = {
    "en": [
        "Can you tell me more about your symptoms?",
        "How long have you been experiencing these symptoms?",
        "On a scale of 1 to 10, how severe is the discomfort or pain?",
        "Are you currently taking any medications or do you have other health conditions?",
        "Is there anything else you would like to share before we complete the pre-screening?"
    ],
    "hi": [
        "क्या आप मुझे अपने लक्षणों के बारे में और बता सकते हैं?",
        "आपको ये लक्षण कब से महसूस हो रहे हैं?",
        "1 से 10 के पैमाने पर, यह दर्द या परेशानी कितनी गंभीर है?",
        "क्या आप वर्तमान में कोई दवाइयाँ ले रहे हैं या आपको कोई अन्य चिकित्सीय समस्या है?",
        "क्या कोई और जानकारी है जो आप डॉक्टर के साथ साझा करना चाहेंगे?"
    ]
}


def get_fallback_question(context_messages: list, language: str = "en") -> str:
    """Choose a sequential question based on conversation turns to avoid repeating the same query."""
    turn_idx = len([m for m in context_messages if m.get("role") == "user"])
    seq_list = _FALLBACK_QUESTIONS_SEQUENTIAL.get(language)
    if seq_list:
        idx = min(turn_idx, len(seq_list) - 1)
        return seq_list[idx]
    
    if turn_idx == 0:
        return _FALLBACK_QUESTIONS.get(language, _FALLBACK_QUESTIONS["en"])
    else:
        seq_list_en = _FALLBACK_QUESTIONS_SEQUENTIAL["en"]
        idx = min(turn_idx, len(seq_list_en) - 1)
        return seq_list_en[idx]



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
			logger.error("Groq Whisper transcription failed: %s", str(e))
			raise e

	def generate_next_question(self, context_messages: list[dict], language: str = "en") -> str:
		"""Generate the next adaptive question in the patient's language."""
		system_prompt = (
			"You are an empathetic, clinical AI pre-screening assistant. Your goal is to gather a clear clinical history "
			"from the patient regarding their symptoms. Ask one adaptive question at a time. Do not use form-like or static scripts. "
			"If the patient has already provided information (e.g. they stated how long they had a cough), DO NOT ask them again "
			"about that detail. "
			"Crucially, once the primary symptom or disease condition is identified (e.g. fever, cough, chest pain), "
			"tailor your questions to be highly relevant to that specific condition. "
			"For example, if they mention fever, ask for their temperature and if they feel chills or cold. "
			"If they mention a cough, ask if it is dry or productive. "
			"Ask about other relevant symptoms (e.g. fever, breathing issues, pain) or severity. "
			"Crucially, you must respond ONLY in the requested language. "
			f"Supported languages: Hindi (hi), Marathi (mr), Bengali (bn), Assamese (as), "
			f"Punjabi (pa), Gujarati (gu), Odia (or), Tamil (ta), Telugu (te), "
			f"Kannada (kn), Malayalam (ml), Urdu (ur), English (en). "
			f"The requested response language code is: {language}."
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
			logger.error("Groq LLM question generation failed: %s", str(e))
			return get_fallback_question(context_messages, language)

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
			logger.error("Structured symptom extraction failed: %s", str(e))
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
			logger.error("Clinical report generation failed: %s", str(e))
			return "Failed to generate AI clinical report. Please review the patient's timeline details directly."
