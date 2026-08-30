import json
import logging
import httpx
from app.config import settings

logger = logging.getLogger("truevoice.nvidia")

NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1"
NVIDIA_MODEL = "meta/llama-3.2-11b-vision-instruct"

_LANGUAGE_MAP = {
    "en": "English",
    "hi": "Hindi / हिंदी",
    "pa": "Punjabi / ਪੰਜਾਬੀ",
    "bn": "Bengali / বাংলা",
    "te": "Telugu / తెలుగు",
    "mr": "Marathi / मराठी",
    "ta": "Tamil / தமிழ்",
    "ur": "Urdu / اردو",
    "gu": "Gujarati / ગુજરાતી",
    "kn": "Kannada / ಕನ್ನಡ",
    "or": "Odia / ଓଡ଼ିଆ",
    "ml": "Malayalam / മലയാളം",
    "as": "Assamese / অসমীয়া"
}

# High-fidelity translations of the default fallback question in 12+ languages
_FALLBACK_QUESTIONS = {
    "en": "Can you tell me more about your symptoms?",
    "hi": "क्या आप मुझे अपने लक्षणों के बारे में और बता सकते हैं?",
    "pa": "ਕੀ ਤੁਸੀਂ ਮੈਨੂੰ ਆਪਣੇ ਲੱਛਣਾਂ ਬਾਰੇ ਹੋਰ ਦੱਸ ਸਕਦੇ ਹੋ?",
    "bn": "আপনি কি আপনার লক্ষণগুলি সম্পর্কে আমাকে আরও কিছু বলতে পারেন?",
    "te": "మీ లక్షణాల గురించి నాకు కొంచెం వివరంగా చెప్పగలరా?",
    "mr": "तुम्ही मला तुमच्या लक्षणांबद्दल अधिक सांगू शकता का?",
    "ta": "உங்கள் அறிகுறிகளைப் பற்றி மேலும் சில விவரங்களைக் கூற முடியுமா?",
    "ur": "کیا آپ مجھے اپنے علامات کے بارے میں مزید بتا سکتے ہیں؟",
    "gu": "શું તમે મને તમારા લક્ષણો વિશે વધુ જણાવી શકો છો?",
    "kn": "ನಿಮ್ಮ ರೋಗಲಕ್ಷಣಗಳ ಬಗ್ಗೆ ನನಗೆ ಇನ್ನೂ ಹೆಚ್ಚಿನ ಮಾಹಿತಿ ನೀಡಬಹುದೇ?",
    "or": "ଆପଣ ଆପଣଙ୍କର ଲକ୍ଷଣ ବିଷୟରେ ମତେ ଆଉ କિଛି କହିପାରିବେ କି?",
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



def generate_next_question(context_messages: list, language: str = "en") -> str:
    """Generate next adaptive pre-screening question via NVIDIA NIM (Llama-3.1-70B), with fallback to Groq."""
    api_key = settings.nvidia_api_key.get_secret_value()
    if not api_key or api_key.startswith("nvapi-mock"):
        logger.warning("[NVIDIA] API key not configured - falling back to Groq for question generation.")
        return _generate_question_groq_fallback(context_messages, language)

    lang_name = _LANGUAGE_MAP.get(language, "English")
    system_prompt = f"""You are an empathetic, clinically responsible AI pre-screening assistant. Your primary task is to collect accurate, relevant patient information by dynamically deciding what question should be asked next based on the patient's symptoms, previous answers, timeline, medical history, and other available data.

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
{lang_name}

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

Your goal is not to ask the maximum number of questions. Your goal is to ask the minimum number of high-value questions needed to obtain a useful and clinically relevant pre-screening history."""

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
        with httpx.Client(timeout=10.0) as client:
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
    except Exception as e:
        logger.warning("[NVIDIA] Question generation failed (%s) - falling back to Groq.", str(e))
        return _generate_question_groq_fallback(context_messages, language)


def _generate_question_groq_fallback(context_messages: list, language: str = "en") -> str:
    """Fallback question generator using Groq's llama-3.3-70b-versatile."""
    from app.services.groq_client import GroqClient
    try:
        groq = GroqClient()
        return groq.generate_next_question(context_messages, language=language)
    except Exception as e:
        logger.warning("[Groq Fallback] Question generation failed (%s) - falling back to Gemini.", str(e))
        return _generate_question_gemini_fallback(context_messages, language)


def summarize_history(events_text: str, previous_summary: str = None) -> str:
    """Summarize patient pre-screening history using NVIDIA NIM Llama-3.1-70B, with fallback to Groq."""
    api_key = settings.nvidia_api_key.get_secret_value()
    if not api_key or api_key.startswith("nvapi-mock"):
        logger.warning("[NVIDIA] API key not configured - falling back to Groq for summarization.")
        return _summarize_history_groq_fallback(events_text, previous_summary)

    if previous_summary:
        system_prompt = (
            "You are an expert clinical summarizer. You are provided with a previous clinical summary and new patient pre-screening events. "
            "Update and extend the previous clinical summary by incorporating the new events, maintaining a professional, concise format. "
            "Do not make diagnostic claims."
        )
        user_content = f"Previous summary:\n{previous_summary}\n\nNew events:\n{events_text}"
    else:
        system_prompt = (
            "You are an expert clinical summarizer. Summarize the patient pre-screening events "
            "and dialogue history into a professional, concise clinical summary. "
            "Highlight chief complaints, severity, timeline, and observations. Do not make diagnostic claims."
        )
        user_content = f"Here is the history to summarize:\n{events_text}"

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_content}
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

    try:
        with httpx.Client(timeout=15.0) as client:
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
    except Exception as e:
        logger.warning("[NVIDIA] Summarization failed (%s) - falling back to Groq.", str(e))
        return _summarize_history_groq_fallback(events_text, previous_summary)


def _summarize_history_groq_fallback(events_text: str, previous_summary: str = None) -> str:
    """Fallback summarizer using Groq's llama-3.3-70b-versatile."""
    from app.services.groq_client import GroqClient
    try:
        groq = GroqClient()
        if previous_summary:
            system_prompt = (
                "You are an expert clinical summarizer. You are provided with a previous clinical summary and new patient pre-screening events. "
                "Update and extend the previous clinical summary by incorporating the new events, maintaining a professional, concise format. "
                "Do not make diagnostic claims."
            )
            user_content = f"Previous summary:\n{previous_summary}\n\nNew events:\n{events_text}"
        else:
            system_prompt = (
                "You are an expert clinical summarizer. Summarize the patient pre-screening events "
                "and dialogue history into a professional, concise clinical summary. "
                "Highlight chief complaints, severity, timeline, and observations. Do not make diagnostic claims."
            )
            user_content = f"Here is the history to summarize:\n{events_text}"

        resp = groq._client.chat.completions.create(
            model="openai/gpt-oss-120b",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content}
            ],
            temperature=0.3,
            max_tokens=500
        )
        summary = resp.choices[0].message.content.strip()
        logger.info("[Groq Fallback] Summary generated successfully.")
        return summary
    except Exception as e:
        logger.warning("[Groq Fallback] Summarization failed (%s) - falling back to Gemini.", str(e))
        return _summarize_history_gemini_fallback(events_text, previous_summary)


def _generate_question_gemini_fallback(context_messages: list, language: str = "en") -> str:
    """Fallback question generator using Gemini's gemini-1.5-flash."""
    import os
    try:
        api_key = settings.gemini_api_key.get_secret_value()
        if not api_key or api_key == "mock-key-for-dev":
            api_key = os.getenv("GEMINI_API_KEY", "")
        if not api_key:
            raise ValueError("Gemini API key is not configured")

        lang_name = _LANGUAGE_MAP.get(language, "English")
        system_prompt = f"""You are an empathetic, clinically responsible AI pre-screening assistant. Your primary task is to collect accurate, relevant patient information by dynamically deciding what question should be asked next based on the patient's symptoms, previous answers, timeline, medical history, and other available data.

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
{lang_name}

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

Your goal is not to ask the maximum number of questions. Your goal is to ask the minimum number of high-value questions needed to obtain a useful and clinically relevant pre-screening history."""

        contents = []
        for msg in context_messages:
            role = "user" if msg.get("role") == "user" else "model"
            contents.append({
                "role": role,
                "parts": [{"text": msg.get("content", "")}]
            })

        payload = {
            "systemInstruction": {
                "parts": [{"text": system_prompt}]
            },
            "contents": contents,
            "generationConfig": {
                "temperature": 0.4,
                "maxOutputTokens": 150
            }
        }

        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={api_key}"
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            question = data["candidates"][0]["content"]["parts"][0]["text"].strip()
            logger.info("[Gemini Fallback] Question generated OK (%d chars).", len(question))
            return question
    except Exception as e:
        logger.error("[Gemini Fallback] Question generation failed: %s", str(e))
        return get_fallback_question(context_messages, language)


def _summarize_history_gemini_fallback(events_text: str, previous_summary: str = None) -> str:
    """Fallback clinical summarizer using Gemini's gemini-1.5-flash."""
    import os
    try:
        api_key = settings.gemini_api_key.get_secret_value()
        if not api_key or api_key == "mock-key-for-dev":
            api_key = os.getenv("GEMINI_API_KEY", "")
        if not api_key:
            raise ValueError("Gemini API key is not configured")

        if previous_summary:
            system_prompt = (
                "You are an expert clinical summarizer. You are provided with a previous clinical summary and new patient pre-screening events. "
                "Update and extend the previous clinical summary by incorporating the new events, maintaining a professional, concise format. "
                "Do not make diagnostic claims."
            )
            user_content = f"Previous summary:\n{previous_summary}\n\nNew events:\n{events_text}"
        else:
            system_prompt = (
                "You are an expert clinical summarizer. Summarize the patient pre-screening events "
                "and dialogue history into a professional, concise clinical summary. "
                "Highlight chief complaints, severity, timeline, and observations. Do not make diagnostic claims."
            )
            user_content = f"Here is the history to summarize:\n{events_text}"

        payload = {
            "systemInstruction": {
                "parts": [{"text": system_prompt}]
            },
            "contents": [
                {
                    "role": "user",
                    "parts": [{"text": user_content}]
                }
            ],
            "generationConfig": {
                "temperature": 0.3,
                "maxOutputTokens": 500
            }
        }

        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={api_key}"
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            summary = data["candidates"][0]["content"]["parts"][0]["text"].strip()
            logger.info("[Gemini Fallback] Summary generated successfully (%d chars).", len(summary))
            return summary
    except Exception as e:
        logger.error("[Gemini Fallback] Summarization failed: %s", str(e))
        return f"Clinical Consultation Summary (Fallback):\n\nPatient presented with symptoms:\n{events_text}"
