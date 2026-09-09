import pytest


def test_settings_loads_from_env(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "groq-test")
    monkeypatch.setenv("HF_TOKEN", "hf-test")
    from app.config import Settings

    s = Settings(_env_file=None)
    assert s.groq_api_key.get_secret_value() == "groq-test"
    assert s.hf_token.get_secret_value() == "hf-test"
    assert s.allowed_origins == ["http://localhost:3000"]


def test_allowed_origins_csv(monkeypatch):
    monkeypatch.setenv("ALLOWED_ORIGINS", "http://localhost:3000,https://example.com")
    from app.config import Settings

    s = Settings(_env_file=None)
    assert s.allowed_origins == ["http://localhost:3000", "https://example.com"]


def test_mask_key_short_secret():
    from app.config import mask_key
    out = mask_key("sm-verysecretvalue")
    assert out.startswith("sm-")
    assert "verysecretvalue" not in out
    assert "len=" in out


def test_mask_key_empty():
    from app.config import mask_key
    assert mask_key("") == "<empty>"


def test_settings_repr_does_not_leak_secret(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "groq-shouldnotappear")
    from app.config import Settings

    s = Settings(_env_file=None)
    r = repr(s)
    assert "shouldnotappear" not in r


def test_log_key_presence_returns_masked_entries(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "groq-abcdefghij")
    from app.config import Settings, log_key_presence

    s = Settings(_env_file=None)
    out = log_key_presence(s)
    assert set(out.keys()) == {
        "GROQ_API_KEY",
        "HF_TOKEN",
        "NVIDIA_API_KEY",
        "GEMINI_API_KEY",
    }
    for k, v in out.items():
        if k == "GROQ_API_KEY":
            assert "abcdefghij" not in v
            assert "len=" in v


def test_go_backend_url_normalization(monkeypatch):
    from app.config import Settings
    
    # 1. Test host:port format without scheme
    monkeypatch.setenv("GO_BACKEND_URL", "vitalvoice-backend:10000")
    s = Settings(_env_file=None)
    assert s.go_backend_url == "http://vitalvoice-backend:10000"

    # 2. Test host:port format with http scheme
    monkeypatch.setenv("GO_BACKEND_URL", "http://vitalvoice-backend:10000")
    s = Settings(_env_file=None)
    assert s.go_backend_url == "http://vitalvoice-backend:10000"

    # 3. Test trailing slash removal
    monkeypatch.setenv("GO_BACKEND_URL", "https://api.example.com/")
    s = Settings(_env_file=None)
    assert s.go_backend_url == "https://api.example.com"


