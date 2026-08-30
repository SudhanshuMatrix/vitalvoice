from typing import Annotated

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
	model_config = SettingsConfigDict(env_file=(".env", "../.env", "../../.env"), extra="ignore")

	groq_api_key: SecretStr = SecretStr("mock-key-for-dev")
	hf_token: SecretStr = SecretStr("mock-token-for-dev")
	nvidia_api_key: SecretStr = SecretStr("nvapi-mock-key-for-dev")
	gemini_api_key: SecretStr = SecretStr("mock-key-for-dev")
	go_backend_url: str = "http://localhost:5000"
	env: str = "dev"
	disable_local_embeddings: bool = False
	allowed_origins: Annotated[list[str], NoDecode] = Field(
		default_factory=lambda: ["http://localhost:3000"]
	)

	@field_validator("allowed_origins", mode="before")
	@classmethod
	def split_csv(cls, v):
		if isinstance(v, str):
			return [s.strip() for s in v.split(",") if s.strip()]
		return v

	@field_validator("go_backend_url", mode="before")
	@classmethod
	def normalise_go_backend_url(cls, v):
		if isinstance(v, str):
			v = v.strip().rstrip("/")
			if v and not (v.startswith("http://") or v.startswith("https://")):
				return f"http://{v}"
		return v


def mask_key(value: str) -> str:
	if not value or value == "mock-key-for-dev":
		return "<empty>"
	head = value[:3]
	return f"{head}****(len={len(value)})"


def log_key_presence(settings: "Settings") -> dict[str, str]:
	return {
		"GROQ_API_KEY": mask_key(settings.groq_api_key.get_secret_value()),
		"HF_TOKEN": mask_key(settings.hf_token.get_secret_value()),
		"NVIDIA_API_KEY": mask_key(settings.nvidia_api_key.get_secret_value()),
		"GEMINI_API_KEY": mask_key(settings.gemini_api_key.get_secret_value()),
	}


settings = Settings()
