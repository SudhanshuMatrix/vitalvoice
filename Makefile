# ==============================================================================
# VITALVOICE SYSTEM DEVELOPMENT MAKEFILE
# ==============================================================================
# Cross-platform commands for managing Go backend, Python AI service, and Next.js.
# Automatically loads variables from the master .env file at the root.

# Load and export environment variables from .env
ifneq (,$(wildcard ./.env))
    include .env
    export
endif

.PHONY: help install run-go run-python run-frontend dev run build clean clean-db

# Default help description
help:
	@echo "VitalVoice Developer Makefile"
	@echo "============================="
	@echo "Usage:"
	@echo "  make install       Install dependencies for Go, Python, and Next.js"
	@echo "  make run-go        Start the Go backend server (port 5000)"
	@echo "  make run-python    Start the FastAPI AI service (port 8000)"
	@echo "  make run-frontend  Start the Next.js development client (port 3000)"
	@echo "  make dev           Run all services concurrently (requires make -j3 dev)"
	@echo "  make run           Run all services concurrently (requires make -j3 run)"
	@echo "  make build         Compile and build Go backend & Next.js frontend"
	@echo "  make clean         Clean build artifacts and local executables"
	@echo "  make clean-db      Clean all records in database (preserves structures)"

# Install dependencies for all sub-folders
install:
	@echo "==> Restoring Go backend dependencies..."
	cd services/auth-backend && go get -v ./...
	@echo "==> Restoring Python AI service dependencies..."
	python -m pip install fastapi uvicorn pydantic pydantic-settings python-dotenv websockets nanoid numpy httpx groq librosa soundfile sentence-transformers scipy python-multipart
	@echo "==> Restoring Next.js frontend dependencies..."
	cd services/frontend && npm.cmd install

# Start the Go backend
run-go:
	@echo "==> Starting Go backend..."
	cd services/auth-backend && go run .

# Start the Python AI service
run-python:
	@echo "==> Starting Python AI service..."
	cd services/ai-backend && python -m uvicorn app.main:app --host 0.0.0.0 --port 8000

# Start the Next.js dev server
run-frontend:
	@echo "==> Starting Next.js frontend..."
	cd services/frontend && npx.cmd next dev --port 3000

# Run all three services in parallel and terminate cleanly on Ctrl+C / Cmd+C
dev:
	python run_services.py
run: dev

# Build compilation artifacts
build:
	@echo "==> Compiling Go binary..."
	cd services/auth-backend && go build -o vitalvoice-backend.exe
	@echo "==> Compiling Next.js production shell..."
	cd services/frontend && npm.cmd run build

# Clean temporary folders and cache files
clean:
	@echo "==> Cleaning cache and local builds..."
	if exist services\auth-backend\vitalvoice-backend.exe del /f /q services\auth-backend\vitalvoice-backend.exe
	if exist services\frontend\.next rmdir /s /q services\frontend\.next
	if exist services\frontend\node_modules rmdir /s /q services\frontend\node_modules

# Clean all database records but preserve structure
clean-db:
	@echo "==> Cleaning all database data records (preserving structures)..."
	cd services/auth-backend && go run . -clean-db
