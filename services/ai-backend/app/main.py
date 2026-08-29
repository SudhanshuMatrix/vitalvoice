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

logger = logging.getLogger("truevoice")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

app = FastAPI(title="TrueVoice AI Service")

origins = [
	"https://truevoice-utbp.onrender.com",
	"https://truevoice-utbp.onrender.com/",
	"https://truevoice-backend-8vlw.onrender.com",
	"https://truevoice-backend-8vlw.onrender.com/",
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
	logger.info("TrueVoice AI Service starting")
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
			model="llama-3.3-70b-versatile",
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
	chat_history: str = Form("[]") # JSON list of messages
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

	# 2. Get Next Question
	try:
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
		"next_question": next_question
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
			model="llama-3.3-70b-versatile",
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
		
		if any(w in query_lower for w in ["symptom", "fever", "cough", "pain", "problem", "ill", "sick"]):
			if symptoms:
				answer_parts.append(f"Recorded symptoms: {', '.join(set(symptoms))}.")
			if transcripts:
				answer_parts.append(f"Timeline logs: \"{'; '.join(set(transcripts[:3]))}\".")
			if not symptoms and not transcripts:
				answer_parts.append("No active symptoms or logs found in the pre-screening context.")
		elif any(w in query_lower for w in ["medicine", "prescribe", "drug", "treatment", "pill", "tablet"]):
			if prescriptions:
				answer_parts.append(f"Prescribed medications: {', '.join(set(prescriptions))}.")
			else:
				answer_parts.append("No active prescriptions found for this history.")
		elif any(w in query_lower for w in ["report", "summary", "synthes"]):
			if reports:
				answer_parts.append(f"Clinical report summary: {reports[0][:200]}...")
			else:
				answer_parts.append("No clinical summary report is currently compiled.")
		else:
			# Default overview summary
			overview = []
			if symptoms:
				overview.append(f"Symptoms: {', '.join(set(symptoms))}")
			if prescriptions:
				overview.append(f"Prescriptions: {', '.join(set(prescriptions))}")
			if transcripts:
				overview.append(f"Recent notes: \"{transcripts[0]}\"")
				
			if overview:
				answer_parts.append("Context records summary: " + " | ".join(overview) + ".")
			else:
				answer_parts.append("I couldn't locate specific details matching your query in this history's pre-screening records.")

		answer_text = " ".join(answer_parts)
		if open_id:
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
				model="llama-3.3-70b-versatile",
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


