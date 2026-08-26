import type { NextConfig } from "next";

/** Proxy API calls to the FastAPI backend so the browser can use same-origin `/api/*` (fixes prod builds that would otherwise call localhost:8000). */
const backendOrigin =
  process.env.BACKEND_HTTP_ORIGIN?.replace(/\/$/, "") ||
  process.env.NEXT_PUBLIC_BACKEND_HTTP_URL?.replace(/\/$/, "") ||
  "http://127.0.0.1:5000";

const nextConfig: NextConfig = {
  async rewrites() {
    const pythonOrigin =
      process.env.AI_SERVICE_URL?.replace(/\/$/, "") ||
      process.env.NEXT_PUBLIC_AI_SERVICE_URL?.replace(/\/$/, "") ||
      "http://127.0.0.1:8000";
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
        source: "/api/:path*",
        destination: `${backendOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
