# 🩺 VitalVoice - AI-Powered Medical Consultation & Clinical Intelligence Platform

> **Smart India Hackathon (SIH 2025) Project**  
> An end-to-end, multi-service clinical intelligence platform bridging real-time voice/video telemedicine, AI pre-screening, live audio transcription, prescription OCR, drug concordance verification, and automated pharmacy fulfillment.

---

![VitalVoice Banner](I will add it)
> **[Image Placeholder: Project Header Banner]** — *I will add it*

---

## 📋 Table of Contents

- [Overview](#-overview)
- [Key Features](#-key-features)
- [Visual Showcase & Screenshots](#-visual-showcase--screenshots)
- [System Architecture & Tech Stack](#-system-architecture--tech-stack)
- [Repository Structure](#-repository-structure)
- [Getting Started](#-getting-started)
  - [Prerequisites](#prerequisites)
  - [Environment Configuration](#environment-configuration)
  - [Running with One-Command Runner](#1-one-command-runner-recommended)
  - [Running with Docker Compose](#2-docker-compose)
  - [Manual Local Development](#3-manual-local-development)
- [Makefile Commands](#-makefile-commands)
- [API & Real-Time WebSocket Specifications](#-api--real-time-websocket-specifications)
- [Contributing & License](#-contributing--license)

---

## 💡 Overview

**VitalVoice** is an advanced healthcare solution created to modernize remote clinical consultations and streamline patient care workflows. By uniting multi-agent AI services, low-latency audio/video streaming, and a high-performance Go backend with PostgreSQL vector search (`pgvector`), VitalVoice empowers medical professionals and patients with:

1. **Intelligent Patient Intake**: Secure pre-screening links that collect symptoms and medical history prior to consultations.
2. **AI Telemedicine Copilot**: Real-time voice transcription, live clinical decision support, differential diagnosis suggestions, and emergency triage alerts.
3. **Safety & Concordance Guardrails**: Automated prescription OCR parsing and drug interaction checks to prevent adverse drug reactions.
4. **Pharmacy Operations Hub**: Synchronized pharmacy inventory, digital prescription fulfillment, and order tracking.

---

## ✨ Key Features

### 🤖 1. AI-Powered Patient Pre-Screening
- Generate tokenized screening links for instant patient onboarding.
- Automated collection of chief complaints, medical background, and vitals.
- AI pre-analysis providing doctors with structured clinical summaries before the session begins.

### 🎙️ 2. Real-Time Consultation & Voice AI Copilot
- High-concurrency WebSockets for live audio and video streaming.
- Sub-second speech-to-text (STT) transcription.
- Real-time AI consultation assistant analyzing conversation transcripts to flag symptoms, recommend tests, and summarize doctor-patient dialogue.

### 📄 3. Prescription OCR & Medical Document Intelligence
- Optical Character Recognition (OCR) for uploaded handwritten/printed prescriptions and lab diagnostic reports.
- Automatic extraction of medicine names, dosages, frequency, and duration.

### ⚠️ 4. Drug Concordance & Interaction Verification
- Vector embeddings (`pgvector`) for fast medical database lookup.
- AI safety engine evaluating drug-drug interactions, contraindications, and potential dosage errors before prescription issuance.

### 🚨 5. Emergency SOS & Dispatch Alert System
- Automated sentiment and severity scoring during consultations.
- One-click emergency ambulance triggering with real-time alert notifications broadcast to doctors and dispatchers.

### 🏬 6. Integrated Pharmacy Portal
- Dedicated pharmacy management interface for managing drug stocks and processing prescriptions.
- Automated validation of incoming prescriptions against inventory.

### 🔐 7. Multi-Role Authentication & Security
- Role-based security for Doctors, Patients, and Pharmacists.
- Support for traditional JWT login and Aadhaar-based identity verification.

---

## 📸 Visual Showcase & Screenshots

### 📱 Patient Pre-Screening Interface
![Pre-Screening Interface](I will add it)
> **[Image Placeholder: Patient Pre-Screening Mobile & Desktop UI]** — *I will add it*

---

### 🎙️ Doctor Consultation Room & Live AI Copilot
![Doctor Consultation Screen](I will add it)
> **[Image Placeholder: Live Video/Voice Call Interface with AI Copilot & Transcription]** — *I will add it*

---

### 📄 Clinical Report & Summary Generation
![Clinical Report](I will add it)
> **[Image Placeholder: Automated Clinical Report & Diagnosis Summary]** — *I will add it*

---

### 💊 Pharmacy Management Dashboard
![Pharmacy Portal](I will add it)
> **[Image Placeholder: Pharmacy Inventory & Prescription Verification Screen]** — *I will add it*

---

## 🏗️ System Architecture & Tech Stack

![System Architecture Diagram](I will add it)
> **[Image Placeholder: Architecture & Data Flow Diagram]** — *I will add it*

### 🛠️ Technology Stack

| Layer | Technology / Tools |
| :--- | :--- |
| **Frontend UI** | Next.js 15, React 19, TypeScript, Tailwind CSS, Framer Motion, Lucide Icons |
| **Core Backend** | Go (Golang 1.22+), Gorilla WebSockets, JWT Authentication, Native HTTP Mux |
| **AI Backend** | Python 3.11+, FastAPI, Uvicorn, Pydantic, Librosa, PyTorch |
| **AI Models & Cloud APIs** | Groq API (LLaMA 3/3.3), NVIDIA NeMo/Nemotron, Speechmatics STT, Sentence-Transformers |
| **Database & Vector Search** | PostgreSQL with `pgvector` (Vector Similarity Search & Patient History Storage) |
| **DevOps & Tooling** | Docker, Docker Compose, Makefile, Python Service Orchestration Runner |

---

## 📁 Repository Structure

```text
VitalVoice/
├── docker/                     # Dockerfiles for individual services
│   ├── Dockerfile.ai
│   ├── Dockerfile.frontend
│   └── Dockerfile.go
├── docs/                       # Project documentation & reference material
├── services/
│   ├── ai-backend/             # Python FastAPI Service (Voice AI, OCR, Concordance, STT)
│   │   ├── app/
│   │   │   ├── api/            # API Endpoints
│   │   │   ├── services/       # Groq, NVIDIA, Speechmatics & Voice/Video analysis modules
│   │   │   └── ws/             # WebSocket handlers for real-time AI
│   │   ├── pyproject.toml
│   │   └── requirements.txt
│   ├── auth-backend/           # Go Core Backend (Auth, Database, Prescriptions, WS Server)
│   │   ├── auth.go
│   │   ├── db.go
│   │   ├── handlers.go
│   │   ├── main.go
│   │   └── pharmacy_handlers.go
│   └── frontend/               # Next.js 15 Web Application
│       ├── app/                # App Router Pages (Consultation, Pre-screening, Dashboards)
│       ├── components/         # Reusable UI Components
│       └── package.json
├── .env                        # Master environment configuration file
├── docker-compose.yml          # Container orchestration configuration
├── Makefile                    # Developer workflow automation script
└── run_services.py             # Cross-platform concurrent service runner
```

---

## 🚀 Getting Started

### Prerequisites

Ensure you have the following installed on your machine:
- **Go**: `v1.22` or higher
- **Python**: `v3.11` or higher
- **Node.js**: `v18.0` or higher (`npm` / `npx`)
- **Docker & Docker Compose** *(Optional, recommended for database setup)*
- **PostgreSQL with `pgvector`** (If running database locally outside Docker)

---

### Environment Configuration

Create a `.env` file in the root directory (or copy from existing environment template):

```env
# Database Configuration
DATABASE_URL=postgres://postgres:secure-db-password-123@localhost:5432/VitalVoice?sslmode=disable

# Authentication Secrets
JWT_SECRET=your-super-secret-jwt-key

# AI Service Credentials
GROQ_API_KEY=gsk_your_groq_api_key_here
HF_TOKEN=hf_your_huggingface_token_here

# Microservice Inter-communication URLs
AI_SERVICE_URL=http://localhost:8000
GO_BACKEND_URL=http://localhost:5000

# Frontend Configuration
NEXT_PUBLIC_BACKEND_HTTP_URL=http://localhost:5000
NEXT_PUBLIC_BACKEND_WS_URL=ws://localhost:5000
NEXT_PUBLIC_AI_ASSISTANT_NAME=VitalVoice Copilot
```

---

### 1. One-Command Runner (Recommended)

You can launch all 3 microservices (Go Backend, Python AI Engine, and Next.js Frontend) simultaneously using the included Python runner script:

```bash
python run_services.py
```
*or using Makefile:*
```bash
make dev
```

The services will start on:
- **Next.js Frontend**: [http://localhost:3000](http://localhost:3000)
- **Go Backend API**: [http://localhost:5000](http://localhost:5000)
- **Python AI Engine**: [http://localhost:8000](http://localhost:8000)

---

### 2. Docker Compose

To run the entire platform (including the PostgreSQL + `pgvector` database container) inside Docker:

```bash
docker-compose up --build
```

To stop all services:
```bash
docker-compose down
```

---

### 3. Manual Local Development

If you prefer launching each service individually in separate terminal windows:

#### Step A: Start Database
```bash
docker-compose up db -d
```

#### Step B: Start Go Backend
```bash
cd services/auth-backend
go run .
```

#### Step C: Start Python AI Service
```bash
cd services/ai-backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### Step D: Start Next.js Frontend
```bash
cd services/frontend
npm install
npm run dev
```

---

## 🛠️ Makefile Commands

The root `Makefile` provides convenient target shortcuts for development:

| Command | Description |
| :--- | :--- |
| `make install` | Install dependencies for Go, Python, and Next.js projects |
| `make run-go` | Launch Go core backend service on port `5000` |
| `make run-python` | Launch FastAPI AI service on port `8000` |
| `make run-frontend` | Launch Next.js frontend client on port `3000` |
| `make dev` / `make run` | Execute concurrent multi-service runner (`run_services.py`) |
| `make build` | Compile Go binary and build production bundle for Next.js |
| `make clean` | Remove compiled executables and temporary build caches |
| `make clean-db` | Wipe database records while preserving table schemas |

---

## 🌐 API & Real-Time WebSocket Specifications

### Core HTTP Endpoints

- `POST /auth/signup` - Register a new medical doctor account.
- `POST /auth/login` - Doctor authentication (returns JWT token).
- `POST /api/auth/aadhaar-login` - Patient Aadhaar login integration.
- `POST /doctors/links` - Generate tokenized pre-screening link for patient.
- `GET /api/pre-screening/{token}` - Resolve pre-screening session & fetch pre-screening state.
- `GET /api/histories/{id}` - Fetch patient consultation history & clinical record.
- `POST /api/histories/{id}/events` - Push timeline event into patient record.
- `POST /api/histories/{id}/messages` - Save consultation chat message.
- `POST /api/histories/{id}/report` - Generate & persist clinical summary report.
- `POST /api/histories/{id}/ambulance` - Trigger emergency ambulance alert.
- `GET /api/pharmacy/inventory` - Fetch pharmacy stock details.
- `POST /api/pharmacy/prescriptions` - Submit & validate digital prescription.

### WebSocket Connections

- `ws://localhost:5000/ws/consultation` - High-frequency WebSocket streaming audio chunks, live STT transcriptions, AI insights, and real-time medical copilot alerts.

---

## 📜 Contributing & License

Developed for **Smart India Hackathon (SIH) 2025**.  
All rights reserved. Designed and developed with ❤️ to revolutionize remote healthcare accessibility.
