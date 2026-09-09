import type { NextConfig } from "next";

/** Ensure origin always has an http/https scheme. Render's fromService property:host gives a bare hostname. */
function normaliseOrigin(raw: string | undefined, fallback: string): string {
  const v = (raw ?? "").replace(/\/$/, "");
  if (!v) return fallback;
  if (v.startsWith("http://") || v.startsWith("https://")) return v;
  return `http://${v}`;
}

/** Proxy API calls to the FastAPI backend so the browser can use same-origin `/api/*` */
const backendOrigin = normaliseOrigin(
  process.env.BACKEND_HTTP_ORIGIN || process.env.NEXT_PUBLIC_BACKEND_HTTP_URL,
  "http://127.0.0.1:5000"
);

const nextConfig: NextConfig = {
  env: {
    ENV: process.env.ENV || "",
    MODE: process.env.MODE || "",
  },
  async rewrites() {
    const pythonOrigin = normaliseOrigin(
      process.env.AI_SERVICE_URL || process.env.NEXT_PUBLIC_AI_SERVICE_URL,
      "http://127.0.0.1:8000"
    );
    return [
      {
        source: "/api/pre-screening/:id/interview",
        destination: `${pythonOrigin}/api/pre-screening/:id/interview`,
      },
      {
        source: "/api/rooms/:path*",
        destination: `${pythonOrigin}/api/rooms/:path*`,
      },
      {
        source: "/api/assistant/transcribe",
        destination: `${pythonOrigin}/api/assistant/transcribe`,
      },
      {
        source: "/api/audio-analysis/checkup",
        destination: `${pythonOrigin}/api/audio-analysis/checkup`,
      },
      {
        source: "/api/summary/:path*",
        destination: `${pythonOrigin}/api/summary/:path*`,
      },
      {
        source: "/auth/:path*",
        destination: `${backendOrigin}/auth/:path*`,
      },
      {
        source: "/doctors/:path*",
        destination: `${backendOrigin}/doctors/:path*`,
      },
      {
        source: "/consultations/:path*",
        destination: `${backendOrigin}/consultations/:path*`,
      },
      {
        source: "/api/:path*",
        destination: `${backendOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
