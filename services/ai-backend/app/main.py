import asyncio
import logging
import json
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, BackgroundTasks, Request, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.config import log_key_presence, settings
from app.services.groq_client import GroqClient
from app.services.voice_analysis import analyze_audio_features, get_voice_emotion, run_hf_audio_checkup
from app.services.video_analysis import analyze_video_frame
from app.services.embeddings import generate_embedding
from app.services import nvidia_client
import httpx

logger = logging.getLogger("vitalvoice")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

app = FastAPI(title="VITALVOICE AI Service")

origins = [
	"https://vitalvoice-utbp.onrender.com",
	"https://vitalvoice-utbp.onrender.com/",
	"https://vitalvoice-backend-8vlw.onrender.com",
	"https://vitalvoice-backend-8vlw.onrender.com/",
	"http://localhost:3000",
	"http://127.0.0.1:3000",
	"http://localhost:5000",
	"http://127.0.0.1:5000",
]

for origin in settings.allowed_origins:
	if origin not in origins:
		origins.append(origin)

app.add_middleware(
	CORSMiddleware,
	allow_origins=origins,
	allow_credentials=True,
	allow_methods=["*"],
	allow_headers=["*"],
)


@app.middleware("http")
async def log_requests_dev(request: Request, call_next):
	if settings.env == "dev":
		import time
		start_time = time.time()
		
		body = await request.body()
		logger.info(f"[DEV LOG] HTTP REQUEST: {request.method} {request.url.path}")
		logger.info(f"[DEV LOG] HEADERS: {dict(request.headers)}")
		if body:
			logger.info(f"[DEV LOG] BODY: {body.decode('utf-8', errors='ignore')}")
			
		async def receive():
			return {"type": "http.request", "body": body, "more_body": False}
		request._receive = receive

		response = await call_next(request)
		
		process_time = time.time() - start_time
		logger.info(f"[DEV LOG] HTTP RESPONSE: Status {response.status_code} | Duration {process_time:.4f}s")
		return response
	else:
		return await call_next(request)

groq_client = GroqClient()

from app.ws.gemini_live import router as gemini_live_router
from app.api.rooms import router as rooms_router
from app.ws.audio import router as audio_router

@app.on_event("startup")
def _log_startup() -> None:
	logger.info("VitalVoice AI Service starting")
	for name, masked in log_key_presence(settings).items():
		logger.info("%s loaded: %s", name, masked)

app.include_router(gemini_live_router)
app.include_router(rooms_router)
app.include_router(audio_router)

# Global exception handler: full traceback in dev, safe message in production
import traceback
from fastapi.responses import JSONResponse

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
	tb = traceback.format_exc()
	logger.error("Unhandled exception on %s %s:\n%s", request.method, request.url.path, tb)
	if settings.env == "dev":
		return JSONResponse(
			status_code=500,
			content={
				"error": type(exc).__name__,
				"detail": str(exc),
				"traceback": tb,
			},
		)
	return JSONResponse(
		status_code=500,
		content={"error": "Internal Server Error", "detail": "An unexpected error occurred. Please try again."},
	)

@app.get("/health")
def health() -> dict:
	return {"ok": True}

@app.websocket("/ws/echo")
async def websocket_echo(websocket: WebSocket):
	await websocket.accept()
	try:
		while True:
			data = await websocket.receive()
			if "text" in data:
				await websocket.send_text(data["text"])
			elif "bytes" in data:
				await websocket.send_bytes(data["bytes"])
	except Exception:
		pass

# 1. Profile rephrasing
class RephraseProfileReq(BaseModel):
	name: str
	specialty: str
	bio: str

@app.post("/api/ai/rephrase-profile")
async def rephrase_profile(req: RephraseProfileReq):
	prompt = (
		f"Rephrase the following bio for Doctor {req.name}, a specialist in {req.specialty}. "
		"Make it clean, highly professional, patient-friendly, and readable. Do NOT add any imaginary credentials, "
		"certifications, or experience. Focus strictly on rephrasing the inputs provided.\n\n"
		f"Input Bio:\n{req.bio}"
	)
	try:
		resp = groq_client._client.chat.completions.create(
			model="openai/gpt-oss-120b",
			messages=[
				{"role": "system", "content": "You are a professional medical writer. Keep it to 2-3 sentences max. Plain text only, no markdown."},
				{"role": "user", "content": prompt}
			],
			temperature=0.3
		)
		summary = resp.choices[0].message.content.strip()
		return {"summary": summary}
	except Exception as e:
		logger.error("Failed to rephrase profile bio: %v", e)
		return {"summary": req.bio}

# 2. Patient Pre-screening Interview Voice Loop
# Background task: Wav2Vec2 + Librosa + Go post
async def run_async_voice_analysis(history_id: str, transcript: str, audio_bytes: bytes):
	try:
		# 1. Local librosa acoustic features (fast, no network)
		features = analyze_audio_features(audio_bytes)

		# 2. HuggingFace full audio checkup: emotion label + VAD (arousal/valence/dominance)
		checkup = await run_hf_audio_checkup(audio_bytes)
		logger.info("[Voice Analysis] HF checkup complete: emotion=%s arousal=%.2f valence=%.2f",
					checkup["emotion"], checkup["arousal"], checkup["valence"])

		# 3. Extract symptom details via Groq LLM
		extracted = groq_client.extract_symptoms(transcript)

		symptom_name = ""
		symptom_severity = 0
		if extracted.get("symptoms"):
			first = extracted["symptoms"][0]
			symptom_name = first.get("name", "")
			symptom_severity = first.get("severity", 0)

		# 4. Generate text embedding for this timeline event
		vector = generate_embedding(transcript)

		# 5. Post consolidated event to Go backend
		go_url = settings.go_backend_url + f"/api/histories/{history_id}/events"
		payload = {
			"transcript": transcript,
			"symptom": symptom_name,
			"severity": symptom_severity,
			"temperature": extracted.get("temperature"),
			"arousal": checkup["arousal"],
			"valence": checkup["valence"],
			"dominance": checkup["dominance"],
			"energy": features["energy"],
			"speaking_rate": features["speaking_rate"],
			"pitch": features["pitch"],
			"pause_ratio": features["pause_ratio"],
			"vector": vector
		}

		async with httpx.AsyncClient() as client:
			resp = await client.post(go_url, json=payload, timeout=10.0)
			if resp.status_code != 201:
				logger.error("Failed to post event to Go: %d", resp.status_code)
				# or we can include the vector in the payload of POST /api/histories/{id}/events!
				# To keep it extremely simple, let's include "vector" in the events payload!
				# Yes! In handlers.go I can read "vector" from the event body and save it to the database!
				# Let's verify if we need to modify Go backend to accept "vector" inside HandleCreateEvent.
				# Actually, yes, that is much cleaner than a separate endpoint.
				# Let's send it in payload.
			else:
				logger.error("Failed to post event to Go: %d", resp.status_code)
	except Exception as e:
		logger.error("Error in background voice analysis task: %v", e)

@app.post("/api/pre-screening/{history_id}/interview")
async def patient_interview(
	history_id: str,
	bg_tasks: BackgroundTasks,
	audio: UploadFile = File(...),
	language: str = Form("en"),
	chat_history: str = Form("[]"), # JSON list of messages
	image: UploadFile = File(None),  # Optional image uploaded during interview for AI visual analysis
):
	try:
		audio_bytes = await audio.read()
		if len(audio_bytes) == 0:
			raise HTTPException(status_code=400, detail="Empty audio file")
	except Exception as e:
		if isinstance(e, HTTPException):
			raise e
		logger.exception("Failed to read audio file")
		raise HTTPException(status_code=500, detail=f"Failed to read audio file: {str(e)}")

	# Read optional image for visual analysis
	image_b64: str | None = None
	image_mime: str = "image/jpeg"
	if image is not None:
		try:
			image_bytes = await image.read()
			if image_bytes:
				import base64
				image_b64 = base64.b64encode(image_bytes).decode("utf-8")
				# Detect MIME type from upload; default to jpeg
				ct = (image.content_type or "").lower()
				if ct in ("image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"):
					image_mime = ct
				else:
					image_mime = "image/jpeg"
				logger.info("[Interview] Patient uploaded image for AI analysis: %s (%d bytes)", image.filename, len(image_bytes))
		except Exception as e:
			logger.warning("[Interview] Failed to read patient image — continuing without it: %s", str(e))
			image_b64 = None

	# 1. Transcribe Whisper (Groq)
	try:
		transcript = groq_client.transcribe_audio(audio_bytes, filename=audio.filename, language=language)
	except Exception as e:
		logger.exception("Groq Whisper transcription failed")
		raise HTTPException(status_code=500, detail=f"Groq Whisper transcription failed: {str(e)}")
	
	# Parse chat history
	try:
		import json
		messages = json.loads(chat_history)
		# Append patient message
		messages.append({"role": "user", "content": transcript})
	except Exception as e:
		logger.exception("Failed to parse chat history")
		raise HTTPException(status_code=500, detail=f"Failed to parse chat history: {str(e)}")

	# 2. Get Next Question — use vision model if patient uploaded an image, else text-only
	try:
		if image_b64:
			logger.info("[Interview] Routing to vision question generator (image present).")
			next_question = nvidia_client.generate_next_question_with_image(
				messages, image_b64=image_b64, mime_type=image_mime, language=language
			)
		else:
			next_question = nvidia_client.generate_next_question(messages, language=language)
	except Exception as e:
		logger.exception("Question generation failed")
		raise HTTPException(status_code=500, detail=f"Question generation failed: {str(e)}")

	# Save user message to Go
	go_msg_url = settings.go_backend_url + f"/api/histories/{history_id}/messages"
	try:
		async with httpx.AsyncClient() as client:
			await client.post(go_msg_url, json={"role": "user", "content": transcript})
			await client.post(go_msg_url, json={"role": "assistant", "content": next_question})
	except Exception as e:
		logger.exception("Posting messages to Go backend failed")
		raise HTTPException(status_code=500, detail=f"Posting messages to Go backend failed (URL: {go_msg_url}): {str(e)}")

	# 3. Fire-and-forget background audio analysis
	bg_tasks.add_task(run_async_voice_analysis, history_id, transcript, audio_bytes)

	return {
		"transcript": transcript,
		"next_question": next_question,
		"image_analysed": image_b64 is not None,
	}

# 3. Sparse Video Frame Analysis
@app.post("/api/pre-screening/{history_id}/video-frame")
async def process_video_frame(history_id: str, file: UploadFile = File(...)):
	try:
		image_bytes = await file.read()
		signals = analyze_video_frame(image_bytes)

		# Post to Go backend if needed, or return to client.
		# The prompt says: "Presentation: exactly the same rule as voice signals — observations only, shown in the doctor's simplified signal view"
		# Let's post it to Go or save it. To keep it simple, we can return it to the client, 
		# or post it to Go backend. Let's post it to Go to be broadcasted to the doctor's dashboard.
		# Go has HandleCreateEvent which broadcasts timeline event, but we can also broadcast video frame signals.
		# Let's post a signal event to Go!
		go_url = settings.go_backend_url + f"/api/histories/{history_id}/events"
		payload = {
			"transcript": "[Video Snapshot Cues Analyzed]",
			"symptom": "",
			"severity": 0,
			"temperature": None,
			"arousal": 0.0,
			"valence": 0.0,
			"dominance": 0.0,
			"energy": 0.0,
			"speaking_rate": 0.0,
			"pitch": 0.0,
			"pause_ratio": 0.0,
			"video_signal": signals # We can include video signals in Go payload!
		}
		async with httpx.AsyncClient() as client:
			await client.post(go_url, json=payload, timeout=5.0)

		return signals
	except Exception as e:
		logger.error("Video frame analysis error: %v", e)
		return get_default_video_signals()

@app.post("/api/audio-analysis/checkup")
async def audio_analysis_checkup(audio: UploadFile = File(...)):
	try:
		audio_bytes = await audio.read()
		if len(audio_bytes) == 0:
			raise HTTPException(status_code=400, detail="Empty audio file")

		# 1. Local librosa acoustic features (fast, no network)
		features = analyze_audio_features(audio_bytes)

		# 2. HuggingFace full audio checkup: emotion label + VAD (arousal/valence/dominance)
		checkup = await run_hf_audio_checkup(audio_bytes)
		
		return {
			"features": features,
			"emotion": checkup.get("emotion", "neutral"),
			"confidence": checkup.get("emotion_confidence", 0.0),
			"arousal": checkup.get("arousal", 0.5),
			"valence": checkup.get("valence", 0.5),
			"dominance": checkup.get("dominance", 0.5),
		}
	except Exception as e:
		logger.error("Audio analysis checkup route error: %v", e)
		raise HTTPException(status_code=500, detail=str(e))

# 4. Transcribe Assistant query
@app.post("/api/assistant/transcribe")

async def transcribe_assistant_query(audio: UploadFile = File(...), language: str = Form("en")):
	try:
		audio_bytes = await audio.read()
		transcript = groq_client.transcribe_audio(audio_bytes, filename=audio.filename, language=language)
		return {"query": transcript}
	except Exception as e:
		logger.error("Assistant transcription failed: %v", e)
		raise HTTPException(status_code=500, detail=str(e))

# 5. Assistant Response Generation
class GenerateAssistantReq(BaseModel):
	query: str
	context_records: list[dict] | None = None
	language: str = "en"

@app.post("/api/assistant/generate")
async def generate_assistant_response(req: GenerateAssistantReq):
	if req.context_records is None:
		req.context_records = []
	system_prompt = (
		"You are a helpful, secure, and permissions-aware Siri-like clinical AI assistant. "
		"Your name is defined by the user interface environment. Answer the user's query about the patient's "
		"pre-screening records, timeline, prescriptions, or attachments. "
		"Crucially, you must follow these rules:\n"
		"1. Answer ONLY using the retrieved context records provided below.\n"
		"2. If the context records do not contain the answer, state clearly that the information is not recorded.\n"
		"3. Do NOT invent, assume, or provide independent clinical diagnostic opinions.\n"
		f"4. AUTO-DETECT the language of the user's query and ALWAYS reply in the EXACT SAME LANGUAGE. "
		f"The client has pre-detected the query language as: '{req.language}'. "
		f"Supported languages: Hindi (hi), Marathi (mr), Bengali (bn), Assamese (as), "
		f"Punjabi (pa), Gujarati (gu), Odia (or), Tamil (ta), Telugu (te), "
		f"Kannada (kn), Malayalam (ml), Urdu (ur), English (en). "
		f"If the query contains Devanagari script → reply in Hindi or Marathi accordingly. "
		f"If Gurmukhi → Punjabi. If Tamil script → Tamil. If Telugu script → Telugu. "
		f"If Kannada script → Kannada. If Malayalam script → Malayalam. "
		f"If Bengali script → Bengali. If Gujarati script → Gujarati. "
		f"If Odia script → Odia. If Perso-Arabic/Nastaliq → Urdu. "
		f"NEVER mix scripts or languages in the same reply.\n"
		"5. Keep the reply concise, warm, and conversational — as if speaking to a doctor naturally.\n"
		"6. Return your response as a JSON object with two keys:\n"
		"   - 'answer': string (the response text in the detected language)\n"
		"   - 'open_attachment_id': string or null (if the user asks to 'show', 'display', 'open', 'view', or 'see' a specific document/image like an X-ray, CT scan, prescription, or medicine photo, find the matching attachment by matching the requested type or title/original_name from the context records and put its ID here. Otherwise, return null).\n\n"
		f"Context Records:\n{json.dumps(req.context_records)}"
	)
	
	try:
		resp = groq_client._client.chat.completions.create(
			model="openai/gpt-oss-120b",
			messages=[
				{"role": "system", "content": system_prompt},
				{"role": "user", "content": req.query}
			],
			temperature=0.2,
			max_tokens=300,
			response_format={"type": "json_object"}
		)
		content = resp.choices[0].message.content.strip()
		return json.loads(content)
	except Exception as e:
		logger.error("Assistant response generation failed: %s. Initiating local clinical RAG fallback.", str(e))
		
		# Local clinical RAG fallback:
		query_lower = req.query.lower()
		
		# Check if the user is asking to open/show an attachment
		open_id = None
		is_requesting_attachment = any(w in query_lower for w in ["show", "display", "open", "see", "view", "attachment", "record", "x-ray", "xray", "ct", "scan", "prescription", "report"])
		if is_requesting_attachment:
			# Try to find a specific match based on query keywords
			for r in req.context_records:
				if r.get("source") == "attachment":
					att_type = str(r.get("type", "")).lower()
					att_name = str(r.get("original_name", "")).lower()
					
					# Match X-ray
					if any(w in query_lower for w in ["x-ray", "xray"]) and ("x-ray" in att_type or "xray" in att_type or "x-ray" in att_name or "xray" in att_name):
						open_id = r.get("id")
						break
					# Match CT scan
					elif any(w in query_lower for w in ["ct", "scan"]) and ("ct" in att_type or "scan" in att_type or "ct" in att_name or "scan" in att_name):
						open_id = r.get("id")
						break
					# Match Prescription
					elif "prescription" in query_lower and ("prescription" in att_type or "prescription" in att_name):
						open_id = r.get("id")
						break
			
			# Fallback to the first attachment if no specific keyword match is found
			if not open_id:
				for r in req.context_records:
					if r.get("source") == "attachment":
						open_id = r.get("id")
						break

		# Generate a helpful summary based on context records
		symptoms = []
		prescriptions = []
		transcripts = []
		reports = []
		
		for r in req.context_records:
			src = r.get("source")
			if src == "timeline_event":
				if r.get("symptom"):
					symptoms.append(f"{r.get('symptom')} (severity: {r.get('severity', 'N/A')}/10)")
				if r.get("transcript"):
					transcripts.append(r.get("transcript"))
			elif src == "prescription":
				prescriptions.append(f"{r.get('medicine_name')} ({r.get('dose', 'as directed')}, {r.get('frequency', 'once daily')} for {r.get('duration', '5 days')})")
			elif src == "clinical_report":
				reports.append(r.get("content", ""))
			elif src == "conversation_message":
				transcripts.append(f"{r.get('role')}: {r.get('content')}")

		# Formulate answer text
		answer_parts = []
		
		is_requesting_age = any(w in query_lower for w in ["age", "how old", "उम्र", "वर्ष", "वय", "বয়স", "वयसु", "வயது", "వయస్సు", "ವಯಸ್ಸು", "പ്രായം", "عمر"])
		is_requesting_name = any(w in query_lower for w in ["name", "who is", "नाम", "नाव", "নাম", "పేరు", "பெயர்", "ಹೆಸರು", "പേര്", "نام"])
		
		patient_age = None
		for r in req.context_records:
			if r.get("source") == "clinical_report":
				content = r.get("content", "")
				import re
				match = re.search(r'(?:उम्र|age|वय|বয়স|वयसु|வயது|వయస్సు|ವಯಸ್ಸು|പ്രായം|عمر)\s*(?:of|is|:|-)?\s*(\d+)|(\d+)\s*(?:वर्ष|years|year|वय|बर्ष|வயது|ఏళ్లు|ವರ್ಷ|ವರ್ഷം|سال)', content, re.IGNORECASE)
				if match:
					patient_age = match.group(1) or match.group(2)
					break
					
		patient_name = None
		for r in req.context_records:
			if r.get("source") == "patient_demographics":
				patient_name = r.get("patient_name")
				break
		if not patient_name:
			for r in req.context_records:
				if r.get("source") == "clinical_report":
					content = r.get("content", "")
					import re
					match = re.search(r'(?:मरीज|patient|রোগী|रुग्ण|நோயாளி|ರೋಗি|രോഗി|مریض)\s*(?:name|नाम|नाव|নাম|పేరు|பெயர்|ಹೆಸರು|പേര്|نام)?\s*(?:is|:|-)?\s*([A-Z][a-zA-Z\s]+|[\u0900-\u097F\s]+)', content, re.IGNORECASE)
					if match:
						patient_name = match.group(1).strip()
						break

		_LOCALIZED_FALLBACKS = {
			"en": "I couldn't locate specific details matching your query in this history's pre-screening records.",
			"hi": "मुझे इस इतिहास के प्री-स्क्रीनिंग रिकॉर्ड में आपकी पूछताछ से मेल खाने वाले विशिष्ट विवरण नहीं मिले।",
			"mr": "मला या इतिहासाच्या पूर्व-स्क्रीनिंग रेकॉर्डमध्ये आपल्या चौकशीशी जुळणारे विशिष्ट तपशील सापडले नाहीत.",
			"bn": "আমি এই ইতিহাসের প্রাক-স্ক্রিনিং রেকর্ডে আপনার প্রশ্নের সাথে মেলে এমন কোনও সুনির্দিষ্ট বিবরণ খুঁজে পাইনি।",
			"te": "ఈ చరిత్ర యొక్క ప్రీ-స్క్రీనింగ్ రికార్డులలో మీ ప్రశ్నకు సరిపోయే నిర్దిష్ట వివరాలను నేను కనుగొనలేకపోयाను.",
			"ta": "இந்த வரலாற்றின் முன்-பரிசோதனை பதிவுகளில் உங்கள் கேள்விக்குரிய குறிப்பிட்ட விவரங்களை என்னால் கண்டுபிடிக்க முடியவில்லை.",
			"ur": "مجھے اس تاریخ کے پری اسکریننگ ریکارڈز میں آپ کے سوال سے میل کھاتا ہوا کوئی خاص تفصیل نہیں ملا۔",
			"gu": "મને આ ઇતિહાસના પ્રી-સ્ક્રીનીંગ રેકોર્ડ્સમાં તમારી પૂછપરછ સાથે મેળ ખાતી કોઈ ચોક્કસ વિગત મળી નથી.",
			"kn": "ಈ ಇತಿಹಾಸದ ಪೂರ್ವ-ಸ್ಕ್ರೀನಿಂಗ್ ದಾಖಲೆಗಳಲ್ಲಿ ನಿಮ್ಮ ಪ್ರಶ್ನೆಗೆ ಹೊಂದುವ ನಿರ್ದಿಷ್ಟ ವಿವರಗಳನ್ನು ಕಂಡುಹಿಡಿಯಲು ನನಗೆ ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
			"ml": "ഈ ചരിത്രത്തിലെ പ്രീ-സ്ക്രീനിംഗ് റെക്കോർഡുകളിൽ നിങ്ങളുടെ അന്വേഷണവുമായി പൊരുത്തപ്പെടുന്ന നിർദ്ദിഷ്ട വിവരങ്ങളൊന്നും കണ്ടെത്താൻ എനിക്ക് കഴിഞ്ഞില്ല.",
			"pa": "ਮੈਨੂੰ ਇਸ ਇਤਿਹਾਸ ਦੇ ਪ੍ਰੀ-ਸਕ੍ਰੀਨਿੰਗ ਰਿਕਾਰਡਾਂ ਵਿੱਚ ਤੁਹਾਡੀ ਪੁੱਛਗਿੱਛ ਨਾਲ ਮੇਲ ਖਾਂਦਾ ਕੋਈ ਖਾਸ ਵੇਰਵਾ ਨਹੀਂ ਮਿਲਿਆ।",
			"or": "ମୁଁ ଏହି ଇତିହାସର ପ୍ରି-ସ୍କ୍ରିନିଂ ରେକର୍ଡରେ ଆପଣଙ୍କ ପ୍ରଶ୍ନର କୌଣସି ନିର୍ଦ୍ଦିଷ୍ଟ ବିବରଣୀ ପାଇଲି ନାହିଁ।",
			"as": "মই এই ইতিহাসৰ প্ৰাক-স্ক্ৰীনিং ৰেকৰ্ডত আপোনাৰ প্ৰশ্নৰ সৈতে মিল থকা কোনো নিৰ্দিষ্ট বিৱৰণ বিচাৰি নাপালোঁ।"
		}

		if is_requesting_age:
			if patient_age:
				local_ages = {
					"en": f"The patient is {patient_age} years old.",
					"hi": f"मरीज की उम्र {patient_age} वर्ष है।",
					"mr": f"रुग्णाचे वय {patient_age} वर्षे आहे.",
					"bn": f"রোগীর বয়স {patient_age} বছর।",
					"te": f"రోగి వయస్సు {patient_age} సంవత్సరాలు.",
					"ta": f"நோயாளியின் வயது {patient_age} ஆண்டுகள்.",
					"ur": f"مریض की उम्र {patient_age} سال ہے۔",
					"gu": f"દર્દીની ઉંમર {patient_age} વર્ષ છે.",
					"kn": f"ರೋಗಿಯ ವಯಸ್ಸು {patient_age} ವರ್ಷಗಳು.",
					"ml": f"രোগിയുടെ പ്രായം {patient_age} വയസ്സാണ്.",
					"pa": f"ਮਰੀਜ਼ ਦੀ ਉਮਰ {patient_age} ਸਾਲ ਹੈ।",
					"or": f"ରୋଗୀଙ୍କ ବୟସ {patient_age} ବର୍ଷ |",
					"as": f"ৰোগীজনৰ বয়স {patient_age} বছৰ।"
				}
				answer_parts.append(local_ages.get(req.language, local_ages["en"]))
			else:
				local_no_age = {
					"en": "The patient's age is not recorded in the clinical summary.",
					"hi": "नैदानिक ​​​​सारांश में मरीज की उम्र दर्ज नहीं है।",
					"mr": "क्लिनिकल समरीमध्ये रुग्णाचे वय नोंदवलेले नाही.",
					"bn": "ক্লিনিকাল সারাংশে রোগীর বয়স রেকর্ড করা নেই।",
					"te": "క్లినికల్ సమ్మరీలో రోగి వయస్సు నమోదు చేయబడలేదు.",
					"ta": "மருத்துவ சுருக்கத்தில் நோயாளியின் வயது பதிவு செய்யப்படவில்லை.",
					"ur": "کلینیکل خلاصہ میں مریض کی عمر درج نہیں ہے۔",
					"gu": "ક્લિનિકલ સારાંશમાં દર્દીની ઉંમર નોંધાયેલી નથી.",
					"kn": "ಕ್ಲಿನಿಕಲ್ ಸಾರಾಂಶದಲ್ಲಿ ರೋಗಿಯ ವಯಸ್ಸನ್ನು ದಾಖಲಿಸಲಾಗಿಲ್ಲ.",
					"ml": "ക്ലിനിക്കൽ സംഗ്രഹത്തിൽ രോഗിയുടെ പ്രായം രേഖപ്പെടുത്തിയിട്ടില്ല.",
					"pa": "ਕਲੀਨਿਕਲ ਸੰਖੇਪ ਵਿੱਚ ਮਰੀਜ਼ ਦੀ ਉਮਰ ਦਰਜ ਨਹੀਂ ਹੈ।",
					"or": "କ୍ଲିନିକାଲ୍ ସାରାଂଶରେ ରୋଗୀଙ୍କ ବୟସ ରେକର୍ਡ ହୋଇନାହିଁ |",
					"as": "ক্লিনিকেন সাৰাংশত ৰোগীজনৰ বয়স লিপিবদ্ধ কৰা হোৱা নাই।"
				}
				answer_parts.append(local_no_age.get(req.language, local_no_age["en"]))
		elif is_requesting_name:
			if patient_name:
				local_names = {
					"en": f"The patient's name is {patient_name}.",
					"hi": f"मरीज का नाम {patient_name} है।",
					"mr": f"रुग्णाचे नाव {patient_name} आहे.",
					"bn": f"রোগীর নাম {patient_name}।",
					"te": f"రోగి పేరు {patient_name}.",
					"ta": f"நோயாளியின் பெயர் {patient_name}.",
					"ur": f"مریض کا نام {patient_name} ہے۔",
					"gu": f"દર્દીનું નામ {patient_name} છે.",
					"kn": f"ರೋಗಿಯ ಹೆಸರು {patient_name}.",
					"ml": f"ರೋಗിയുടെ പേര് {patient_name} എന്നാണ്.",
					"pa": f"ਮਰੀਜ਼ ਦਾ ਨਾਂ {patient_name} ਹੈ।",
					"or": f"ರୋਗୀଙ୍କ ନାମ {patient_name} |",
					"as": f"ৰোগীজনৰ নাম {patient_name}।"
				}
				answer_parts.append(local_names.get(req.language, local_names["en"]))
			else:
				local_no_name = {
					"en": "The patient's name is not specified.",
					"hi": "मरीज का नाम निर्दिष्ट नहीं है।",
					"mr": "रुग्णाचे नाव निर्दिष्ट केलेले नाही.",
					"bn": "রোগীর নাম নির্দিষ্ট করা নেই।",
					"te": "రోగి పేరు పేర్కొనబడలేదు.",
					"ta": "நோயாளியின் பெயர் குறிப்பிடப்படவில்லை.",
					"ur": "مریض کا نام درج نہیں ہے۔",
					"gu": "દર્દીનું નામ દર્શાવેલ નથી.",
					"kn": "ರೋಗಿಯ ಹೆಸರನ್ನು ಉಲ್ಲೇಖಿಸಿಲ್ಲ.",
					"ml": "ರೋಗിയുടെ പേര് വ്യക്തമാക്കിയിട്ടില്ല.",
					"pa": "ਮਰੀਜ਼ ਦਾ ਨਾਂ ਨਿਰਧਾਰਤ ਨਹੀਂ ਹੈ।",
					"or": "ରୋਗୀଙ୍କ ନାମ ନିର୍ଦ्ଦିଷ୍ଟ କରାଯାଇନାହିଁ |",
					"as": "ৰোগীজনৰ নাম উল্লেখ কৰা হোৱা নাই।"
				}
				answer_parts.append(local_no_name.get(req.language, local_no_name["en"]))
		
		# Other fallback classifications
		is_requesting_symptoms = any(w in query_lower for w in ["symptom", "fever", "cough", "pain", "problem", "ill", "sick", "बुखार", "खांसी", "दर्द", "तकलीफ", "परेशानी", "लक्षण", "शिकायत", "सीने में दर्द"])
		is_requesting_meds = any(w in query_lower for w in ["medicine", "prescribe", "drug", "treatment", "pill", "tablet", "दवा", "इलाज", "गोली", "दवाई", "औषध"])
		is_requesting_report = any(w in query_lower for w in ["report", "summary", "synthes", "रिपोर्ट", "सारांश", "समरी"])

		if not answer_parts:
			if is_requesting_symptoms:
				if symptoms:
					msg = {
						"en": f"Recorded symptoms: {', '.join(set(symptoms))}.",
						"hi": f"दर्ज किए गए लक्षण: {', '.join(set(symptoms))}।"
					}
					answer_parts.append(msg.get(req.language, msg["en"]))
				if transcripts:
					msg = {
						"en": f"Timeline logs: \"{'; '.join(set(transcripts[:3]))}\".",
						"hi": f"टाइमलाइन लॉग: \"{'; '.join(set(transcripts[:3]))}\"।"
					}
					answer_parts.append(msg.get(req.language, msg["en"]))
				if not symptoms and not transcripts:
					msg = {
						"en": "No active symptoms or logs found in the pre-screening context.",
						"hi": "प्री-स्क्रीनिंग संदर्भ में कोई सक्रिय लक्षण या लॉग नहीं मिले।"
					}
					answer_parts.append(msg.get(req.language, msg["en"]))
			elif is_requesting_meds:
				if prescriptions:
					msg = {
						"en": f"Prescribed medications: {', '.join(set(prescriptions))}.",
						"hi": f"निर्धारित दवाएं: {', '.join(set(prescriptions))}।"
					}
					answer_parts.append(msg.get(req.language, msg["en"]))
				else:
					msg = {
						"en": "No active prescriptions found for this history.",
						"hi": "इस इतिहास के लिए कोई सक्रिय नुस्खे नहीं मिले।"
					}
					answer_parts.append(msg.get(req.language, msg["en"]))
			elif is_requesting_report:
				if reports:
					msg = {
						"en": f"Clinical report summary: {reports[0][:200]}...",
						"hi": f"नैदानिक ​​रिपोर्ट सारांश: {reports[0][:200]}..."
					}
					answer_parts.append(msg.get(req.language, msg["en"]))
				else:
					msg = {
						"en": "No clinical summary report is currently compiled.",
						"hi": "वर्तमान में कोई नैदानिक ​​सारांश रिपोर्ट संकलित नहीं है।"
					}
					answer_parts.append(msg.get(req.language, msg["en"]))

		if not answer_parts:
			# Default overview summary
			overview = []
			if symptoms:
				overview.append(f"Symptoms: {', '.join(set(symptoms))}")
			if prescriptions:
				overview.append(f"Prescriptions: {', '.join(set(prescriptions))}")
			if transcripts:
				overview.append(f"Recent notes: \"{transcripts[0]}\"")
				
			if overview:
				if req.language == "hi":
					answer_parts.append("संदर्भ रिकॉर्ड सारांश: " + " | ".join(overview) + "।")
				else:
					answer_parts.append("Context records summary: " + " | ".join(overview) + ".")
			else:
				answer_parts.append(_LOCALIZED_FALLBACKS.get(req.language, _LOCALIZED_FALLBACKS["en"]))

		answer_text = " ".join(answer_parts)
		if open_id:
			if req.language == "hi":
				answer_text += " मैं आपके लिए अनुरोधित चिकित्सा रिकॉर्ड अनुलग्नक प्रदर्शित कर रहा हूँ।"
			else:
				answer_text += " I am displaying the requested medical record attachment for you now."
			
		return {
			"answer": answer_text,
			"open_attachment_id": open_id
		}

class EmbedRequest(BaseModel):
	text: str

@app.post("/api/ai/embed")
def embed_text(req: EmbedRequest):
	try:
		vector = generate_embedding(req.text)
		return {"vector": vector}
	except Exception as e:
		logger.error("Failed to generate embedding: %v", e)
		raise HTTPException(status_code=500, detail=str(e))


class SummaryRequest(BaseModel):
	events: list[dict]

@app.post("/api/summary/{history_id}")
async def summarize_patient_history(history_id: str, req: SummaryRequest):
	# 1. Fetch previous summary from Go backend
	previous_summary = None
	try:
		go_history_url = settings.go_backend_url + f"/api/histories/{history_id}"
		async with httpx.AsyncClient() as client:
			resp = await client.get(go_history_url, headers={"X-Internal-Call": "true"}, timeout=5.0)
			if resp.status_code == 200:
				hdata = resp.json()
				previous_summary = hdata.get("report")
	except Exception as e:
		logger.error(f"Error fetching previous summary from Go backend: {e}")

	# 2. Format the events into text representation
	events_text = ""
	for idx, evt in enumerate(req.events):
		etype = evt.get("type", "unknown")
		if etype == "timeline_event":
			sym = f", symptom: {evt['symptom']}" if evt.get("symptom") else ""
			sev = f", severity: {evt['severity']}" if evt.get("severity") else ""
			temp = f", temp: {evt['temperature']}" if evt.get("temperature") else ""
			events_text += f"[{idx+1}] User speech transcript: '{evt.get('transcript', '')}'{sym}{sev}{temp}\n"
		elif etype == "message":
			events_text += f"[{idx+1}] {evt.get('role', 'unknown').capitalize()}: '{evt.get('content', '')}'\n"

	# 3. If previous summary not found, use the last timeline event and update checking symptoms in Go backend
	if not previous_summary:
		last_symptom = None
		for evt in reversed(req.events):
			if evt.get("type") == "timeline_event" and evt.get("symptom"):
				last_symptom = evt.get("symptom")
				break
		
		symptom_suffix = last_symptom.strip() if last_symptom else "General"
		new_category = f"Checking Symptoms - {symptom_suffix.capitalize()}"
		try:
			go_update_url = settings.go_backend_url + f"/api/histories/{history_id}"
			async with httpx.AsyncClient() as client:
				await client.put(go_update_url, json={"condition_category": new_category}, headers={"X-Internal-Call": "true"}, timeout=5.0)
				logger.info(f"Updated condition category to: {new_category}")
		except Exception as e:
			logger.error(f"Error updating condition category in Go backend: {e}")

	summary = None
	# 4. Call NVIDIA summarizer
	try:
		summary = nvidia_client.summarize_history(events_text, previous_summary)
	except Exception as e:
		logger.warning(f"NVIDIA summarization failed: {e}. Falling back to Groq...")
		# 5. Fallback to Groq
		try:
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

			resp = groq_client._client.chat.completions.create(
				model="openai/gpt-oss-120b",
				messages=[
					{"role": "system", "content": system_prompt},
					{"role": "user", "content": user_content}
				],
				temperature=0.3,
				max_tokens=500
			)
			summary = resp.choices[0].message.content.strip()
			logger.info("[Groq] Summary generated successfully via fallback.")
		except Exception as e2:
			logger.error(f"Groq summarization fallback also failed: {e2}")
			raise HTTPException(status_code=500, detail="Both NVIDIA and Groq summarization failed")

	# 6. Save the summary back to Go backend report endpoint
	if summary:
		try:
			go_report_url = settings.go_backend_url + f"/api/histories/{history_id}/report"
			async with httpx.AsyncClient() as client:
				resp = await client.post(go_report_url, json={"content": summary}, timeout=10.0)
				if resp.status_code != 200:
					logger.error(f"Failed to post summary report to Go backend: status={resp.status_code}")
		except Exception as e:
			logger.error(f"Error posting summary to Go backend: {e}")

	return {"summary": summary}


def extract_text_and_ocr(pdf_bytes: bytes) -> str:
	import fitz
	from PIL import Image
	import io

	try:
		doc = fitz.open(stream=pdf_bytes, filetype="pdf")
	except Exception as e:
		logger.error(f"[OCR] Failed to open PDF bytes with fitz: {e}")
		return f"[Error: Failed to open PDF document: {e}]"

	extracted_pages = []
	for page_num, page in enumerate(doc):
		text = page.get_text()
		if text and len(text.strip()) > 20:
			extracted_pages.append(f"--- Page {page_num + 1} (Digital Text) ---\n{text.strip()}")
		else:
			# If digital text is empty, try to OCR the page by rendering it
			try:
				import easyocr
				# Initialize reader (using CPU)
				reader = easyocr.Reader(['en', 'hi'], gpu=False)

				import numpy as np
				pix = page.get_pixmap(dpi=150)
				img_data = pix.tobytes("png")
				img = Image.open(io.BytesIO(img_data))
				img_np = np.array(img)

				ocr_res = reader.readtext(img_np)
				if ocr_res:
					ocr_text = "\n".join([item[1] for item in ocr_res])
					extracted_pages.append(f"--- Page {page_num + 1} (Local OCR Text) ---\n{ocr_text}")
				else:
					extracted_pages.append(f"--- Page {page_num + 1} (No text detected via OCR) ---")
			except Exception as ocr_err:
				logger.error(f"[OCR] Failed to perform OCR on page {page_num + 1}: {ocr_err}")
				extracted_pages.append(f"--- Page {page_num + 1} (OCR Error: {ocr_err}) ---")

	return "\n\n".join(extracted_pages)


def merge_summary_with_pdf(previous_summary: str | None, pdf_text: str) -> str:
	api_key = settings.nvidia_api_key.get_secret_value()
	system_prompt = (
		"You are an expert clinical assistant. Your task is to update and extend the patient's existing Clinical Pre-Consult Report Summary "
		"by incorporating the findings from their newly uploaded PDF medical report.\n\n"
		"Guidelines:\n"
		"1. Analyze the newly uploaded medical report text.\n"
		"2. Review the existing pre-consult summary (if any).\n"
		"3. Integrate the extracted PDF information (such as lab results, values, prescriptions, diagnostic impressions) into the summary. Do not lose any details from the existing pre-consult summary (such as chief complaints, vocal observations, or pre-screening dialogue).\n"
		"4. Structure the updated report cleanly using markdown. Use clear sections like:\n"
		"   - Chief Complaints & Timeline (existing pre-screening info)\n"
		"   - Vocal Biomarkers & Speech observations (existing pre-screening info)\n"
		"   - Uploaded PDF Medical Report Summary (new OCR findings, including test dates, key metrics/values with reference ranges if abnormal, and findings)\n"
		"   - Clinical Observations & Summary (synthesized summary of the patient's condition)\n"
		"5. Keep the tone professional, objective, and clinical. Do not make diagnostic claims. If abnormal values are present in the PDF, list them exactly as reported."
	)

	user_content = f"Existing Clinical Pre-Consult Report Summary:\n{previous_summary or 'None (No previous summary)'}\n\nNewly Uploaded PDF Medical Report Text:\n{pdf_text}"

	# Try NVIDIA Llama NIM
	if api_key and not api_key.startswith("nvapi-mock"):
		try:
			headers = {
				"Authorization": "Bearer " + api_key,
				"Content-Type": "application/json",
				"Accept": "application/json",
			}
			payload = {
				"model": "meta/llama-3.2-11b-vision-instruct",
				"messages": [
					{"role": "system", "content": system_prompt},
					{"role": "user", "content": user_content}
				],
				"temperature": 0.3,
				"max_tokens": 1000,
				"stream": False,
			}
			with httpx.Client(timeout=30.0) as client:
				resp = client.post(
					"https://integrate.api.nvidia.com/v1/chat/completions",
					headers=headers,
					json=payload,
				)
				resp.raise_for_status()
				data = resp.json()
				return data["choices"][0]["message"]["content"].strip()
		except Exception as e:
			logger.warning(f"[NVIDIA PDF Merge] Failed: {e}. Falling back to Groq.")

	# Fallback to Groq
	try:
		from app.services.groq_client import GroqClient
		groq = GroqClient()
		resp = groq._client.chat.completions.create(
			model="openai/gpt-oss-120b",
			messages=[
				{"role": "system", "content": system_prompt},
				{"role": "user", "content": user_content}
			],
			temperature=0.3,
			max_tokens=1000
		)
		return resp.choices[0].message.content.strip()
	except Exception as e:
		logger.error(f"[Groq PDF Merge] Failed: {e}")
		# Final fallback: plain text concatenation
		return (
			f"{previous_summary or ''}\n\n"
			f"### Uploaded PDF Medical Report Summary\n"
			f"Text extracted from PDF:\n{pdf_text}"
		)


@app.post("/api/ai/ocr-pdf-report")
async def ocr_pdf_report(health_history_id: str = Form(...), file: UploadFile = File(...)):
	# 1. Read file bytes
	try:
		pdf_bytes = await file.read()
	except Exception as e:
		logger.error(f"Failed to read uploaded PDF file: {e}")
		raise HTTPException(status_code=400, detail=f"Failed to read file: {str(e)}")

	# 2. Local PDF text extraction and OCR (Offline)
	logger.info(f"[PDF OCR] Starting local text extraction & OCR for history {health_history_id}...")
	extracted_text = extract_text_and_ocr(pdf_bytes)
	logger.info(f"[PDF OCR] Local extraction finished. Character count: {len(extracted_text)}")

	# 3. Fetch previous summary from Go backend
	previous_summary = None
	try:
		go_history_url = settings.go_backend_url + f"/api/histories/{health_history_id}"
		async with httpx.AsyncClient() as client:
			resp = await client.get(go_history_url, headers={"X-Internal-Call": "true"}, timeout=5.0)
			if resp.status_code == 200:
				hdata = resp.json()
				previous_summary = hdata.get("report")
	except Exception as e:
		logger.error(f"Error fetching previous summary from Go backend: {e}")

	# 4. Merge previous summary with extracted PDF text
	logger.info("[PDF OCR] Merging PDF content with clinical summary...")
	summary = merge_summary_with_pdf(previous_summary, extracted_text)

	# 5. Save the summary back to Go backend report endpoint
	if summary:
		try:
			go_report_url = settings.go_backend_url + f"/api/histories/{health_history_id}/report"
			async with httpx.AsyncClient() as client:
				resp = await client.post(go_report_url, json={"content": summary}, timeout=10.0)
				if resp.status_code != 200:
					logger.error(f"Failed to post summary report to Go backend: status={resp.status_code}")
		except Exception as e:
			logger.error(f"Error posting summary to Go backend: {e}")

	return {"summary": summary}



