import subprocess
import sys
import time
import signal
import os

def load_dotenv():
    # Priority list of env files
    paths = [".env", "services/ai-backend/.env", "services/auth-backend/.env"]
    loaded = False
    for path in paths:
        if os.path.exists(path):
            print(f"==> Loading environment variables from: {path}")
            with open(path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith("#"):
                        continue
                    if "=" in line:
                        key, val = line.split("=", 1)
                        key = key.strip()
                        val = val.strip()
                        if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
                            val = val[1:-1]
                        # Set env only if not already set in current shell
                        if key not in os.environ:
                            os.environ[key] = val
            loaded = True
    if not loaded:
        print("==> Warning: No .env configuration file found in workspace.")

# Load environment variables
load_dotenv()

processes = []

def signal_handler(sig, frame):
    print("\n==> Stopping all services (VitalVoice)...")
    for p in processes:
        try:
            # Terminate process group or process
            p.terminate()
            p.wait(timeout=2)
        except Exception:
            try:
                p.kill()
            except Exception:
                pass
    sys.exit(0)

# Register interrupt signals
signal.signal(signal.SIGINT, signal_handler)
signal.signal(signal.SIGTERM, signal_handler)

try:
    print("==> Starting Go backend...")
    go_cmd = ["go", "run", "."]
    # On Windows, we use shell=True to locate go correctly in user PATH
    go_proc = subprocess.Popen(go_cmd, cwd="services/auth-backend", shell=(sys.platform == "win32"))
    processes.append(go_proc)

    print("==> Starting Python AI service...")
    py_cmd = [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
    py_proc = subprocess.Popen(py_cmd, cwd="services/ai-backend", shell=(sys.platform == "win32"))
    processes.append(py_proc)

    print("==> Starting Next.js frontend...")
    next_cmd = ["npx", "next", "dev", "--port", "3000"]
    next_proc = subprocess.Popen(next_cmd, cwd="services/frontend", shell=(sys.platform == "win32"))
    processes.append(next_proc)

    print("==> All services started. Press Ctrl+C (Cmd+C on macOS) to stop everything.")
    
    while True:
        time.sleep(1)
        # If any of the services dies, clean up and terminate the others
        for p in processes:
            if p.poll() is not None:
                print(f"\n==> Process {p.pid} exited. Cleaning up...")
                signal_handler(None, None)
except KeyboardInterrupt:
    signal_handler(None, None)
except Exception as e:
    print(f"Error occurred: {e}")
    signal_handler(None, None)
