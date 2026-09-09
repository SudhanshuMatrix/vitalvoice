import logging
from app.config import settings

logger = logging.getLogger("vitalvoice.embeddings")

_model = None

# Eagerly load the model at import time unless disabled to prevent OOM
if not settings.disable_local_embeddings:
	try:
		from sentence_transformers import SentenceTransformer
		logger.info("Pre-loading sentence-transformers/all-MiniLM-L6-v2 model at startup...")
		_model = SentenceTransformer("all-MiniLM-L6-v2")
		logger.info("Embedding model loaded and ready.")
	except Exception as e:
		logger.error("Failed to pre-load sentence-transformers model: %s. Mock vectors will be used.", str(e))
else:
	logger.info("Local sentence-transformers embedding model disabled (bypassed to prevent OOM). Mock fallback active.")

def get_model():
	return _model

def generate_embedding(text: str) -> list[float]:
	"""Generate a 384-dimensional vector embedding for the input text."""
	model = get_model()
	if model is not None:
		try:
			embedding = model.encode(text)
			return embedding.tolist()
		except Exception as e:
			logger.error("Embedding generation failed: %s", str(e))

	# Fallback mock embedding: 384 deterministic dimensions
	logger.warning("Using mock embedding vector fallback")
	import random
	random.seed(hash(text))
	return [random.uniform(-1, 1) for _ in range(384)]
