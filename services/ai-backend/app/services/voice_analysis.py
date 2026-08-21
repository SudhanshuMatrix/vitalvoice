import io
import logging
import numpy as np
import librosa
import soundfile as sf
import httpx
from app.config import settings

logger = logging.getLogger("truevoice.voice_analysis")

def analyze_audio_features(audio_data: bytes) -> dict:
	"""Extract voice features using librosa (energy, pitch, speaking rate, pause ratio)."""
	try:
		# Read PCM16 or compressed container audio bytes (WAV, WebM, Ogg, etc.)
		try:
			y, sr = librosa.load(io.BytesIO(audio_data), sr=16000)
		except Exception as e:
			logger.warning("[Voice Analysis] librosa.load failed, trying soundfile: %s", str(e))
			try:
				with sf.SoundFile(io.BytesIO(audio_data)) as f:
					y = f.read(dtype="float32")
					sr = f.samplerate
					if sr != 16000:
						y = librosa.resample(y, orig_sr=sr, target_sr=16000)
						sr = 16000
			except Exception as sf_err:
				logger.error("[Voice Analysis] soundfile load failed: %s. Falling back to np.frombuffer.", str(sf_err))
				y = np.frombuffer(audio_data, dtype=np.int16).astype(np.float32) / 32768.0
				sr = 16000

		if len(y) == 0:
			return get_default_features()

		# 1. RMS Energy
		rms = librosa.feature.rms(y=y)
		energy = float(np.mean(rms))

		# 2. Pitch (f0) via YIN
		try:
			# Avoid running on very short or silent audio to prevent errors
			if energy > 0.01 and len(y) > 512:
				f0 = librosa.yin(y, fmin=60, fmax=400, sr=sr)
				# Filter out NaN/zeros
				valid_f0 = f0[~np.isnan(f0)]
				valid_f0 = valid_f0[valid_f0 > 0]
				pitch = float(np.mean(valid_f0)) if len(valid_f0) > 0 else 120.0
			else:
				pitch = 120.0
		except Exception as e:
			logger.warning("Pitch extraction failed: %v", e)
			pitch = 120.0

		# 3. Pause Ratio & Speaking Rate
		# Frame-level energy to identify silent parts
		# Let's say a pause is any 100ms window where RMS is < 15% of mean RMS
		threshold = 0.15 * (np.mean(rms) if np.mean(rms) > 0.001 else 0.01)
		silent_frames = np.sum(rms < threshold)
		total_frames = rms.shape[1]
		pause_ratio = float(silent_frames / total_frames) if total_frames > 0 else 0.0

		# Speaking rate estimate based on onset envelope peaks (syllables)
		onset_env = librosa.onset.onset_strength(y=y, sr=sr)
		peaks = librosa.util.peak_pick(onset_env, pre_max=3, post_max=3, pre_avg=3, post_avg=5, delta=0.5, wait=10)
		duration_sec = len(y) / sr
		speaking_rate = float(len(peaks) / (duration_sec / 60.0)) if duration_sec > 0 else 0.0

		# Limit speaking rate to sensible values
		if speaking_rate > 350:
			speaking_rate = 120.0

		return {
			"energy": round(energy, 4),
			"pitch": round(pitch, 2),
			"pause_ratio": round(pause_ratio, 4),
			"speaking_rate": round(speaking_rate, 2)
		}
	except Exception as e:
		logger.error("Librosa voice analysis failed: %v", e)
		return get_default_features()

def get_default_features() -> dict:
	return {
		"energy": 0.05,
		"pitch": 120.0,
		"pause_ratio": 0.15,
		"speaking_rate": 110.0
	}

async def get_voice_emotion(audio_data: bytes) -> dict:
	"""Call Hugging Face Inference API to get valence, arousal, dominance (VAD)."""
	default_vad = {"arousal": 0.5, "valence": 0.5, "dominance": 0.5}
	
	hf_token = settings.hf_token.get_secret_value()
	if not hf_token:
		logger.warning("HF_TOKEN not set, using default VAD scores")
		return default_vad

	try:
		# Convert raw PCM16 bytes to a standard WAV file in-memory for the HF API
		y = np.frombuffer(audio_data, dtype=np.int16)
		wav_io = io.BytesIO()
		sf.write(wav_io, y, 16000, format='WAV', subtype='PCM_16')
		wav_bytes = wav_io.getvalue()

		url = "https://api-inference.huggingface.co/models/audeering/wav2vec2-large-robust-12-ft-emotion-msp-dim"
		headers = {"Authorization": f"Bearer {hf_token}"}

		async with httpx.AsyncClient(timeout=10.0) as client:
			resp = await client.post(url, headers=headers, content=wav_bytes)
			if resp.status_code == 200:
				result = resp.json()
				# The model outputs a list of scores for arousal, valence, dominance
				# e.g., [{"label": "arousal", "score": 0.6}, ...] or similar
				vad = {}
				for item in result:
					label = item.get("label", "").lower()
					score = item.get("score", 0.5)
					if "arousal" in label:
						vad["arousal"] = round(score, 3)
					elif "valence" in label:
						vad["valence"] = round(score, 3)
					elif "dominance" in label:
						vad["dominance"] = round(score, 3)
				
				# Ensure all keys exist
				for key in ["arousal", "valence", "dominance"]:
					if key not in vad:
						vad[key] = 0.5
				return vad
			else:
				logger.warning("HF Inference API returned status %d: %s", resp.status_code, resp.text)
	except Exception as e:
		logger.error("Hugging Face VAD analysis failed: %v", e)
	
	return default_vad


async def run_hf_audio_checkup(audio_data: bytes) -> dict:
	"""
	Run a full HuggingFace audio checkup combining:
	  - Speech emotion classification (ehcalabres/wav2vec2-lg-xlsr-en-speech-emotion-recognition)
	  - Arousal/Valence/Dominance VAD (audeering/wav2vec2-large-robust-12-ft-emotion-msp-dim)

	Returns a unified checkup dict with both emotion label and VAD scores.
	"""
	default_checkup = {
		"emotion": "neutral",
		"emotion_confidence": 0.0,
		"arousal": 0.5,
		"valence": 0.5,
		"dominance": 0.5,
		"provider": "huggingface",
	}

	hf_token = settings.hf_token.get_secret_value()
	if not hf_token or hf_token.startswith("mock"):
		logger.warning("[HF Audio Checkup] HF_TOKEN not configured – returning defaults.")
		return default_checkup

	# Build a standard PCM WAV buffer from input audio container
	try:
		try:
			y, sr = librosa.load(io.BytesIO(audio_data), sr=16000)
		except Exception as load_err:
			logger.warning("[HF Audio Checkup] librosa load failed: %s, parsing raw PCM16", str(load_err))
			y = np.frombuffer(audio_data, dtype=np.int16).astype(np.float32) / 32768.0
		
		wav_io = io.BytesIO()
		sf.write(wav_io, y, 16000, format="WAV", subtype="PCM_16")
		wav_bytes = wav_io.getvalue()
	except Exception as e:
		logger.error("[HF Audio Checkup] WAV conversion failed: %s", str(e))
		wav_bytes = audio_data

	headers = {"Authorization": f"Bearer {hf_token}"}

	# 1. Emotion classification
	emotion_label = "neutral"
	emotion_confidence = 0.0
	try:
		emotion_url = "https://api-inference.huggingface.co/models/ehcalabres/wav2vec2-lg-xlsr-en-speech-emotion-recognition"
		async with httpx.AsyncClient(timeout=12.0) as client:
			resp = await client.post(emotion_url, headers=headers, content=wav_bytes)
			if resp.status_code == 200:
				results = resp.json()
				# Results is a list of [{label, score}, ...]  sorted by score desc
				if results and isinstance(results, list):
					# Flatten nested list if needed
					flat = results[0] if isinstance(results[0], list) else results
					if flat:
						top = max(flat, key=lambda x: x.get("score", 0))
						emotion_label = top.get("label", "neutral").lower()
						emotion_confidence = round(top.get("score", 0.0), 3)
						logger.info("[HF Audio Checkup] Emotion: %s (%.2f)", emotion_label, emotion_confidence)
			else:
				logger.warning("[HF Emotion] Status %d: %s", resp.status_code, resp.text[:200])
	except Exception as e:
		logger.error("[HF Audio Checkup] Emotion classification error: %s", str(e))

	# 2. VAD scores (arousal/valence/dominance) – reuse existing get_voice_emotion logic inline
	vad = {"arousal": 0.5, "valence": 0.5, "dominance": 0.5}
	try:
		vad_url = "https://api-inference.huggingface.co/models/audeering/wav2vec2-large-robust-12-ft-emotion-msp-dim"
		async with httpx.AsyncClient(timeout=12.0) as client:
			resp = await client.post(vad_url, headers=headers, content=wav_bytes)
			if resp.status_code == 200:
				result = resp.json()
				for item in result:
					label = item.get("label", "").lower()
					score = item.get("score", 0.5)
					if "arousal" in label:
						vad["arousal"] = round(score, 3)
					elif "valence" in label:
						vad["valence"] = round(score, 3)
					elif "dominance" in label:
						vad["dominance"] = round(score, 3)
				logger.info("[HF Audio Checkup] VAD: %s", vad)
			else:
				logger.warning("[HF VAD] Status %d: %s", resp.status_code, resp.text[:200])
	except Exception as e:
		logger.error("[HF Audio Checkup] VAD analysis error: %s", str(e))

	return {
		"emotion": emotion_label,
		"emotion_confidence": emotion_confidence,
		"arousal": vad["arousal"],
		"valence": vad["valence"],
		"dominance": vad["dominance"],
		"provider": "huggingface",
	}
