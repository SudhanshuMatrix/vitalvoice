# TrueVoice Deployment & Hosting Guide

This guide provides step-by-step instructions to deploy all components of the TrueVoice Pre-screening and Doctor Assistance Platform on free-tier services.

---

## Architecture Components
1. **PostgreSQL Database**: Hosted on **Supabase** or **Neon** (includes free `pgvector` support).
2. **Go Backend Service**: Hosted on **Render** (Web Service).
3. **Python FastAPI AI Service**: Hosted on **Render** (Web Service).
4. **Next.js Frontend**: Hosted on **Render** or **Vercel**.

---

## Step 1: Database Provisioning (Neon / Supabase)

1. Go to [Neon.tech](https://neon.tech) or [Supabase.com](https://supabase.com) and create a free account.
2. Create a new project/database.
3. Retrieve your database connection string (`DATABASE_URL`).
   - Format: `postgres://username:password@hostname:5432/dbname?sslmode=require`
4. Connect to your database using a client (or Neon's SQL Editor) and verify that the extensions can load:
   ```sql
   CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
   *(Note: The Go backend migrations will automatically execute these statements on startup, but ensuring permission is available is recommended).*

---

## Step 2: Deploy Python FastAPI AI Service (Render)

1. Sign up on [Render.com](https://render.com).
2. Create a new **Web Service** and connect it to your GitHub repository.
3. Configure the following service settings:
   - **Root Directory**: `backend`
   - **Runtime**: `Python`
   - **Build Command**: `pip install -r pyproject.toml` or `pip install fastapi uvicorn pydantic pydantic-settings python-dotenv websockets nanoid numpy httpx groq librosa soundfile sentence-transformers scipy python-multipart`
   - **Start Command**: `uvicorn app.main:app --host 0.0.0.0 --port 8000`
4. Add the following Environment Variables in the Render Dashboard:
   - `GROQ_API_KEY`: *(Your Groq API key for Whisper and LLM)*
   - `HF_TOKEN`: *(Your Hugging Face User Access Token)*
   - `GO_BACKEND_URL`: `https://your-go-backend-url.onrender.com` (Add this after deploying Step 3, or update it later)
5. Deploy and copy the service's Live URL (e.g., `https://truevoice-ai.onrender.com`).

---

## Step 3: Deploy Go Backend Service (Render)

1. Create a new **Web Service** on Render and connect your repository.
2. Configure the following service settings:
   - **Root Directory**: `go-backend`
   - **Runtime**: `Go`
   - **Build Command**: `go build -o truevoice-backend`
   - **Start Command**: `./truevoice-backend`
3. Add the following Environment Variables:
   - `DATABASE_URL`: *(Your Neon/Supabase connection string from Step 1)*
   - `JWT_SECRET`: *(A secure string for token signing)*
   - `AI_SERVICE_URL`: `https://truevoice-ai.onrender.com` (Your FastAPI Live URL from Step 2)
   - `PORT`: `10000` (Render binds Web Services to port 10000 by default)
4. Deploy and copy the Live URL (e.g., `https://truevoice-backend.onrender.com`).
5. (Optional) Go back to your Python service on Render and update `GO_BACKEND_URL` with this Go Live URL.

---

## Step 4: Deploy Next.js Frontend (Vercel / Render)

### Option A: Vercel (Recommended)
1. Go to [Vercel.com](https://vercel.com) and create a project.
2. Select the `frontend` directory as the framework root.
3. Configure build settings:
   - **Build Command**: `next build`
   - **Install Command**: `npm install`
4. Configure Environment Variables:
   - `NEXT_PUBLIC_BACKEND_HTTP_URL`: `https://truevoice-backend.onrender.com`
   - `NEXT_PUBLIC_BACKEND_WS_URL`: `wss://truevoice-backend.onrender.com` (Use `wss://` for secure WebSockets on HTTPS)
   - `NEXT_PUBLIC_AI_ASSISTANT_NAME`: `"TrueVoice AI Assistant"`
5. Deploy! Vercel handles SSL, caching, and routing rules automatically.

### Option B: Render (Static Site)
1. Create a **Static Site** on Render.
2. Root Directory: `frontend`
3. Build Command: `npm run build`
4. Publish Directory: `frontend/out` (Make sure your `next.config.ts` includes `output: 'export'` if deploying as static export, or deploy as a **Web Service** using `npm run start` if using server rewrites).

---

## Hosting Everything in One Place (Docker Compose on a VPS)

For full architectural control, privacy, and low-latency, you can host all services (Go, Python, Next.js, and Postgres) in one place on a single Virtual Private Server (VPS) such as a DigitalOcean Droplet, AWS EC2 Instance, or Linode using **Docker Compose**.

### Prerequisites
- Docker and Docker Compose installed on your host server.
- The master `.env` file at your project root containing valid keys (`GROQ_API_KEY`, `HF_TOKEN`, `JWT_SECRET`).

### Deployment Steps
1. SSH into your VPS.
2. Clone the repository and navigate to the project root:
   ```bash
   git clone <your-repo-url> truevoice && cd truevoice
   ```
3. Create your `.env` file containing secrets:
   ```bash
   cp .env.example .env # or write directly
   ```
4. Build and start all services in the background:
   ```bash
   docker compose up --build -d
   ```
5. Check that all containers are healthy:
   ```bash
   docker compose ps
   ```

### Port Mappings on host:
- **Port 3000**: Next.js Web Frontend (Accessible to users)
- **Port 5000**: Go Backend API (Protected by Nginx/SSL proxy if needed)
- **Port 8000**: FastAPI AI Service (Internal and not exposed externally except to Docker)
- **Port 5432**: PostgreSQL with pgvector (Internal to Docker bridge network)

