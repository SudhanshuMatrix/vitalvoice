import asyncio
import json
import logging
import base64
import os
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException
import httpx
import websockets

from app.config import settings
from app.rooms import rooms as rooms_mgr

logger = logging.getLogger("vitalvoice.gemini_live")

router = APIRouter()

@router.websocket("/ws/gemini-live/{role}/{room_id}")
async def gemini_live_proxy(ws: WebSocket, role: str, room_id: str):
	is_valid = True
	err_msg = ""
	status_code = 400

	# 1. Verify room exists
	room = rooms_mgr.get(room_id)
	if room is None:
		is_valid = False
		err_msg = f"unknown room: {room_id}"
		status_code = 404
	else:
		# 2. Get API key
		api_key = settings.gemini_api_key.get_secret_value()
		if not api_key or api_key == "mock-key-for-dev":
			api_key = os.getenv("GEMINI_API_KEY", "")
			if not api_key:
				is_valid = False
				err_msg = "Gemini API Key not configured"
				status_code = 403

	if not is_valid:
		dev_mode = (os.getenv("MODE") or os.getenv("ENV") or settings.env or "").lower() == "dev"
		if dev_mode:
			await ws.accept()
			await ws.send_json({"error": err_msg, "status": status_code})
			await ws.close(code=4000)
			return
		else:
			raise HTTPException(status_code=500, detail="Internal Server Error")

	await ws.accept()
	logger.info(f"[gemini_live] Connected: role={role}, room={room_id}")
	
	# Fetch API key again for connection
	api_key = settings.gemini_api_key.get_secret_value()
	if not api_key or api_key == "mock-key-for-dev":
		api_key = os.getenv("GEMINI_API_KEY", "")
			
	# 3. Connect to Gemini Multimodal Live API
	# BidiGenerateContent endpoint
	gemini_url = f"wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key={api_key}"
	
	user_transcript = []
	assistant_transcript = []
	
	try:
		async with websockets.connect(gemini_url) as gemini_ws:
			logger.info(f"[gemini_live] Connected to Gemini Live API for room {room_id}")
			
			async def gemini_to_client():
				nonlocal user_transcript, assistant_transcript
				try:
					async for message in gemini_ws:
						# Forward to client browser directly
						await ws.send_text(message)
						
						# Inspect for transcript logging
						try:
							msg_json = json.loads(message)
							
							# Extract user transcript
							input_trans = msg_json.get("serverContent", {}).get("inputTranscription", {})
							if input_trans and input_trans.get("text"):
								text = input_trans["text"]
								user_transcript.append(text)
								logger.info(f"[gemini_live] User input transcript: {text}")
								
							# Extract assistant transcript
							output_trans = msg_json.get("serverContent", {}).get("outputTranscription", {})
							if output_trans and output_trans.get("text"):
								text = output_trans["text"]
								assistant_transcript.append(text)
								logger.info(f"[gemini_live] Model output transcript: {text}")
								
							# If turn complete or interrupted, save transcripts to DB via Go backend
							turn_complete = msg_json.get("serverContent", {}).get("turnComplete")
							interrupted = msg_json.get("serverContent", {}).get("interrupted")
							
							if (turn_complete or interrupted):
								# Save user message if any collected
								if user_transcript:
									full_user_text = " ".join(user_transcript).strip()
									user_transcript = []
									if full_user_text:
										# Save user message to Go backend
										async with httpx.AsyncClient() as client:
											await client.post(
												f"{settings.go_backend_url}/api/histories/{room_id}/messages",
												json={"role": "user", "content": full_user_text},
												timeout=5.0
											)
											logger.info(f"[gemini_live] Saved user transcript to Go: {full_user_text}")
											
								# Save assistant message if any collected
								if assistant_transcript:
									full_assistant_text = " ".join(assistant_transcript).strip()
									assistant_transcript = []
									if full_assistant_text:
										# Save assistant message to Go backend
										async with httpx.AsyncClient() as client:
											await client.post(
												f"{settings.go_backend_url}/api/histories/{room_id}/messages",
												json={"role": "assistant", "content": full_assistant_text},
												timeout=5.0
											)
											logger.info(f"[gemini_live] Saved assistant transcript to Go: {full_assistant_text}")
						except Exception as e:
							logger.error(f"[gemini_live] Error parsing server message: {e}")
				except Exception as e:
					logger.error(f"[gemini_live] Error in gemini_to_client: {e}")
					
			async def client_to_gemini():
				try:
					while True:
						client_msg = await ws.receive()
						if "text" in client_msg:
							# Text message (JSON setup, etc.)
							await gemini_ws.send(client_msg["text"])
						elif "bytes" in client_msg:
							# Binary PCM chunks. Wrap in realtimeInput mediaChunk
							raw_bytes = client_msg["bytes"]
							b64_data = base64.b64encode(raw_bytes).decode('utf-8')
							payload = {
								"realtimeInput": {
									"mediaChunks": [
										{
											"mimeType": "audio/pcm;rate=16000",
											"data": b64_data
										}
									]
								}
							}
							await gemini_ws.send(json.dumps(payload))
				except WebSocketDisconnect:
					logger.info("[gemini_live] Client browser disconnected")
				except Exception as e:
					logger.error(f"[gemini_live] Error in client_to_gemini: {e}")
					
			await asyncio.gather(gemini_to_client(), client_to_gemini())
			
	except Exception as e:
		logger.error(f"[gemini_live] Proxy error: {e}")
	finally:
		logger.info(f"[gemini_live] Disconnected: role={role}, room={room_id}")
		try:
			await ws.close()
		except:
			pass
