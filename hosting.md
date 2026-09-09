# VitalVoice Deployment & Free Hosting Guide (Without Vercel/Netlify)

This guide provides step-by-step instructions to deploy all components of the VitalVoice platform entirely on free-tier cloud services without utilizing Vercel or Netlify. 

Under this setup, all three application services are hosted on **Render**, with the database hosted on **Neon** or **Supabase**.

---

## Project Structure & Architecture

VitalVoice is composed of multiple microservices. When hosting, ensure you use the correct subdirectory context:
1. **Database**: PostgreSQL with `pgvector` extension support.
2. **Go Backend Service**: Found in [`services/auth-backend`](file:///d:/Hackathons/SIH2025/truevoice/services/auth-backend).
3. **Python FastAPI AI Service**: Found in [`services/ai-backend`](file:///d:/Hackathons/SIH2025/truevoice/services/ai-backend).
4. **Next.js Frontend**: Found in [`services/frontend`](file:///d:/Hackathons/SIH2025/truevoice/services/frontend).

---

## Option A: All Services on Render + Neon (Fully Managed & Free)

This path utilizes free tiers of **Neon/Supabase** for the database, and **Render** for the frontend, Go backend, and Python FastAPI backend.

### Recommended: One-Click Blueprint Deployment (render.yaml)

Render supports **Blueprints** (Infrastructure as Code) which allows you to spin up the entire VitalVoice stack (frontend, Go backend, and Python backend) in a single action, automatically routing services together.

1. Commit and push the [`render.yaml`](file:///d:/Hackathons/SIH2025/truevoice/render.yaml) file to your repository.
2. In your Render Dashboard, click **New** -> **Blueprint**.
3. Select your Git repository.
4. Render will automatically parse the blueprint configuration and display a form asking you for the required API credentials:
   - `DATABASE_URL` (from Neon/Supabase)
   - `GROQ_API_KEY`, `HF_TOKEN`, `GEMINI_API_KEY`, `NVIDIA_API_KEY`
   - `NEXT_PUBLIC_BACKEND_WS_URL` (Enter your Go backend URL using `wss://`, e.g., `wss://vitalvoice-backend.onrender.com`)
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (Optional, to enable persistent cloud attachments)
5. Click **Apply**. Render will automatically build, deploy, and link the three services together!

---

### Alternative: Manual Step-by-Step Deployment

### Step 1: Provision a Free PostgreSQL Database (Neon or Supabase)

1. Go to [Neon.tech](https://neon.tech) or [Supabase.com](https://supabase.com) and sign up for a free account.
2. Create a new project and select your preferred region.
3. Retrieve your **Connection String** (`DATABASE_URL`).
   - Format: `postgres://<username>:<password>@<hostname>/<dbname>?sslmode=require`

> [!WARNING]
> **Free Tier Database Limits:**
> - **Neon**: 0.5 GiB storage, 1 project, automatic suspension after 84 hours of inactivity (automatically wakes up upon the next connection).
> - **Supabase**: 500 MB database storage, 2 active projects, 5 GB monthly bandwidth, automatic pausing after 1 week of inactivity (requires manual wakeup via dashboard).

---

### Step 2: Deploy Python FastAPI AI Service (Render)

1. Sign up on [Render.com](https://render.com).
2. Click **New** -> **Web Service** and connect it to your GitHub repository.
3. Configure the following service settings:
   - **Name**: `vitalvoice-ai`
   - **Root Directory**: `services/ai-backend`
   - **Runtime**: `Python`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT`
4. Add the following **Environment Variables**:
   - `GROQ_API_KEY`: *(Your Groq API key for Whisper and LLM)*
   - `HF_TOKEN`: *(Your Hugging Face Read Access Token)*
   - `GEMINI_API_KEY`: *(Your Google Gemini Live WebSocket API key)*
   - `NVIDIA_API_KEY`: *(Your NVIDIA NIM API key)*
   - `ENV`: `production`
   - `DISABLE_LOCAL_EMBEDDINGS`: `true` *(Crucial for Render Free Tier: disables local PyTorch model loading to prevent 512 MB Out-Of-Memory crashes and loops)*
5. Deploy and copy the service's Live URL (e.g., `https://vitalvoice-ai.onrender.com`).

> [!IMPORTANT]
> **Render Free Tier Limits (Python AI Service):**
> - **512 MB RAM Limit**: The free tier of Render enforces a strict 512 MB RAM limit. To avoid Out-of-Memory (OOM) crashes, **do not load machine learning models locally** on this instance. The application is pre-configured to offload inference using external APIs (Groq, Hugging Face Serverless, and Gemini API keys).
> - **15-minute Inactivity Sleep**: Render free services automatically spin down after 15 minutes of inactivity. Waking up the service on the first request will take **50–90 seconds**.

---

### Step 3: Deploy Go Backend Service (Render)

1. Click **New** -> **Web Service** on Render and connect your repository.
2. Configure the following service settings:
   - **Name**: `vitalvoice-backend`
   - **Root Directory**: `services/auth-backend`
   - **Runtime**: `Go`
   - **Build Command**: `go build -o vitalvoice-backend`
   - **Start Command**: `./vitalvoice-backend`
3. Add the following **Environment Variables**:
   - `DATABASE_URL`: *(Your Neon/Supabase connection string from Step 1)*
   - `JWT_SECRET`: *(A secure string for token signing, e.g. generated via `openssl rand -hex 32`)*
   - `AI_SERVICE_URL`: `https://vitalvoice-ai.onrender.com` *(Your FastAPI Live URL from Step 2)*
   - `PORT`: `10000` *(Render binds Web Services to port 10000 by default)*
   - `ENV`: `production`
   - `SUPABASE_URL`: *(Optional - Your Supabase project URL, e.g., `https://xyz.supabase.co`, to enable persistent cloud uploads)*
   - `SUPABASE_SERVICE_ROLE_KEY`: *(Optional - Your Supabase service_role API key to authenticate uploads)*
   - `SUPABASE_STORAGE_BUCKET`: *(Optional - Supabase Storage bucket name, e.g., `attachments`. Defaults to `attachments` if left empty)*
4. Deploy and copy the Live URL (e.g., `https://vitalvoice-backend.onrender.com`).

---

### Step 4: Deploy Next.js Frontend (Render)

Since the frontend utilizes Next.js [`rewrites()`](file:///d:/Hackathons/SIH2025/truevoice/services/frontend/next.config.ts) to proxy API requests to both the Go and FastAPI backends, a static export (`output: 'export'`) won't work out-of-the-box. We deploy Next.js as a Node Web Service on Render.

1. Click **New** -> **Web Service** on Render and connect your repository.
2. Configure the following service settings:
   - **Name**: `vitalvoice-frontend`
   - **Root Directory**: `services/frontend`
   - **Runtime**: `Node`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm run start`
3. Configure the **Environment Variables**:
   - `NEXT_PUBLIC_BACKEND_HTTP_URL`: `https://vitalvoice-backend.onrender.com` *(Your Go Backend URL from Step 3)*
   - `NEXT_PUBLIC_BACKEND_WS_URL`: `wss://vitalvoice-backend.onrender.com` *(Make sure to use `wss://` for secure WebSockets over HTTPS)*
   - `NEXT_PUBLIC_AI_ASSISTANT_NAME`: `"VitalVoice AI Assistant"`
4. Click **Deploy Web Service**.

> [!WARNING]
> **Free Tier Instance Hours on Render (Shared Quota):**
> Render limits free accounts to **750 free instance hours per month** across all services. Because we are running 3 Web Services (Python, Go, Frontend), running them continuously would use up 750 hours in 10 days (3 services × 24 hours × 10 days = 720 hours).
> **Do not ping the services to keep them awake.** Allow them to spin down (sleep) when not in use to ensure you stay within Render's free tier hours.

---

## Option B: The Ultimate 100% Free Option (Docker Compose on Oracle Cloud Always Free VM)

If you wish to bypass all cold starts, sleep timers, and the 750-hour Render quota limit, you can host the **entire VitalVoice stack** (PostgreSQL database, Next.js, Go backend, and Python FastAPI) for free, forever, with **zero spin-downs or cold starts** on the **Oracle Cloud (OCI) Always Free Tier**.

### OCI Free Tier Specifications:
- **Shape**: `VM.Standard.A1.Flex` (ARM Ampere Processor)
- **Resources**: Up to 4 ARM OCPUs, 24 GB of RAM, and 200 GB SSD storage.

### Step 1: Launch your OCI Compute VM
1. Register for an [Oracle Cloud Always Free Account](https://www.oracle.com/cloud/free/).
2. Create a Compute Instance:
   - **Operating System**: Ubuntu 22.04 LTS (AArch64).
   - **Compute Shape**: Select Ampere standard shape, allocate **2 OCPUs and 12 GB RAM**.
   - **Networking**: Assign a public IPv4 address and download your SSH private key `.key` file.

### Step 2: Open Ingress Security Ports in OCI
By default, Oracle Cloud blocks external traffic. Open the required ports in your OCI Dashboard:
1. Go to **Networking** -> **Virtual Cloud Networks** -> Click on your VCN.
2. Select **Security Lists** in the left sidebar and click on your default security list.
3. Click **Add Ingress Rules** and configure:
   - **Source CIDR**: `0.0.0.0/0`
   - **IP Protocol**: `TCP`
   - **Destination Port Range**: `80, 443, 3000, 5000` *(80/443 for web/SSL, 3000 for frontend, 5000 for Go backend)*
   - **Description**: VitalVoice traffic ports

### Step 3: Install Docker and Docker Compose
SSH into your instance (`ssh -i private_key.key ubuntu@your-vps-ip`) and run:
```bash
sudo apt update && sudo apt upgrade -y

# Install Docker
sudo apt install docker.io -y
sudo systemctl enable --now docker

# Install Docker Compose v2 (ARM64 specific)
sudo mkdir -p /usr/local/lib/docker/cli-plugins/
sudo curl -SL https://github.com/docker/compose/releases/download/v2.24.1/docker-compose-linux-aarch64 -o /usr/local/lib/docker/cli-plugins/docker-compose
sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose

# Allow your user to run Docker commands without sudo
sudo usermod -aG docker $USER
newgrp docker
```

### Step 4: Clone and Configure the Application
1. Clone the project:
   ```bash
   git clone <your-repo-url> vitalvoice && cd vitalvoice
   ```
2. Copy the environment template:
   ```bash
   cp .env.example .env
   ```
3. Edit the `.env` file (`nano .env`) and set your API keys:
   - `GROQ_API_KEY`, `HF_TOKEN`, `GEMINI_API_KEY`, `NVIDIA_API_KEY`, `JWT_SECRET`
   - Configure the public URLs pointing to your VM's IP address:
     - `NEXT_PUBLIC_BACKEND_HTTP_URL=http://<YOUR_VPS_IP>:5000`
     - `NEXT_PUBLIC_BACKEND_WS_URL=ws://<YOUR_VPS_IP>:5000`
     - *Note: If you set up an SSL reverse proxy (Step 6), use `https://yourdomain` and `wss://yourdomain`.*
4. Open the VM's local firewall ports (Ubuntu has restrictive iptables rules pre-configured in Oracle Cloud):
   ```bash
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw allow 3000/tcp
   sudo ufw allow 5000/tcp
   ```

### Step 5: Start All Services
Build and launch the stack using Docker Compose:
```bash
docker compose up --build -d
```
At this point, you can access the frontend in your browser at `http://<YOUR_VPS_IP>:3000`!

---

### Step 6: (Recommended) Setup Nginx and Let's Encrypt for Secure Microphone/Audio
Modern browsers block microphone and audio capture APIs unless the website is loaded via a secure origin (`localhost` or `https://`). To enable consultations, set up SSL:

1. Map a domain or a free subdomain (e.g. from [DuckDNS](https://www.duckdns.org/)) to your VM's public IP.
2. Install Nginx and Certbot:
   ```bash
   sudo apt install nginx certbot python3-certbot-nginx -y
   ```
3. Create an Nginx site configuration file:
   ```bash
   sudo nano /etc/nginx/sites-available/vitalvoice
   ```
4. Paste the following configuration, replacing `yourdomain.com` with your actual domain:
   ```nginx
   server {
       listen 80;
       server_name yourdomain.com;

       # 1. Frontend Router (Next.js)
       location / {
           proxy_pass http://localhost:3000;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
           proxy_cache_bypass $http_upgrade;
       }

       # 2. Go Backend HTTP Routes
       location /auth/ {
           proxy_pass http://localhost:5000;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }

       location /doctors/ {
           proxy_pass http://localhost:5000;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }

       location /api/ {
           proxy_pass http://localhost:5000;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }

       # 3. Go Backend WebSockets Gateway
       location /ws {
           proxy_pass http://localhost:5000;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection "upgrade";
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_read_timeout 86400s;
           proxy_send_timeout 86400s;
       }
   }
   ```
5. Enable the site and restart Nginx:
   ```bash
   sudo ln -s /etc/nginx/sites-available/vitalvoice /etc/nginx/sites-enabled/
   sudo rm -f /etc/nginx/sites-enabled/default
   sudo nginx -t
   sudo systemctl restart nginx
   ```
6. Obtain and configure the Let's Encrypt SSL certificate:
   ```bash
   sudo certbot --nginx -d yourdomain.com
   ```
7. Finally, update the client endpoints in your `.env` to use the SSL domain:
   ```env
   NEXT_PUBLIC_BACKEND_HTTP_URL=https://yourdomain.com
   NEXT_PUBLIC_BACKEND_WS_URL=wss://yourdomain.com
   ```
8. Restart your Docker containers to apply the new environment:
   ```bash
   docker compose down && docker compose up -d
   ```
Your app is now fully functional, secure (`https` and `wss` for micro-transmissions), hosted 100% for free with zero cold starts!
