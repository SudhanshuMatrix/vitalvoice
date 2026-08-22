"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { BlurFade } from "@/components/ui/blur-fade";
import { BorderBeam } from "@/components/ui/border-beam";
import { NumberTicker } from "@/components/ui/number-ticker";
import { TypingAnimation } from "@/components/ui/typing-animation";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { DotPattern } from "@/components/ui/dot-pattern";
import { Marquee } from "@/components/ui/marquee";
import { cn } from "@/lib/utils";
import { BACKEND_HTTP } from "@/lib/types";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import NavBar from "@/components/NavBar";

/* -------------------------------------------------------------------------- */
/* Waveform                                                                   */
/* -------------------------------------------------------------------------- */

function Waveform({ bars = 48, className }: { bars?: number; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("relative flex items-end justify-center gap-[3px] h-24", className)}
    >
      {/* bars */}
      {Array.from({ length: bars }).map((_, i) => {
        const mid = Math.abs(i - bars / 2) / (bars / 2);
        const h = 18 + Math.round((1 - mid) * 58 + Math.sin(i * 0.9) * 10);
        return (
          <span
            key={i}
            className="tv-bar w-[3px] rounded-full bg-orange-500/80"
            style={{
              height: `${h}%`,
              animationDelay: `${(i % 12) * 80}ms`,
              animationDuration: `${900 + (i % 7) * 90}ms`,
            }}
          />
        );
      })}

      {/* sweeping scanner line */}
      <span className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="tv-scan absolute top-0 h-full w-[24%] bg-gradient-to-r from-transparent via-orange-400/30 to-transparent" />
      </span>

      {/* centerline */}
      <span className="pointer-events-none absolute left-0 right-0 top-1/2 h-px bg-neutral-200/80" />
    </div>
  );
}

/* Staggered wordmark: per-letter blur + slide reveal                         */
function Wordmark() {
  const letters = "TRUEVOICE".split("");
  return (
    <h1 className="text-center font-['Space_Grotesk'] font-black tracking-[-0.045em] leading-[0.88] text-[clamp(2.2rem,13vw,11rem)] flex justify-center">
      {letters.map((ch, i) => (
        <motion.span
          key={i}
          initial={{ y: "40%", opacity: 0, filter: "blur(16px)" }}
          animate={{ y: "0%", opacity: 1, filter: "blur(0px)" }}
          transition={{
            delay: 0.25 + i * 0.06,
            duration: 0.9,
            ease: [0.2, 0.8, 0.2, 1],
          }}
          className={cn(
            "inline-block",
            i < 4 ? "text-neutral-900" : "text-orange-500"
          )}
        >
          {ch}
        </motion.span>
      ))}
    </h1>
  );
}

/* -------------------------------------------------------------------------- */
/* Concordance demo card                                                      */
/* -------------------------------------------------------------------------- */

const DEMO_BIOMARKERS = [
  { name: "arousal (distress)", value: 0.78, delay: "0.6s" },
  { name: "valence (negativity)", value: 0.71, delay: "0.9s" },
  { name: "pause_ratio", value: 0.64, delay: "1.2s" },
  { name: "speaking_rate (slow)", value: 0.58, delay: "1.5s" },
];

function DemoCard() {
  return (
    <div className="relative rounded-2xl border border-neutral-200 bg-white p-4 md:p-8 shadow-[0_1px_0_rgba(0,0,0,0.04),0_30px_60px_-30px_rgba(0,0,0,0.18)] overflow-hidden">
      <BorderBeam
        size={220}
        duration={9}
        colorFrom="#f97316"
        colorTo="#fb923c"
        borderWidth={1.2}
      />

      {/* header strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6 border-b border-neutral-100 pb-4">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-60 tv-pulse-dot" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
          </span>
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-500">
            Live consultation · room{" "}
            <span className="font-mono text-neutral-800">4829</span>
          </span>
        </div>
        <span className="text-[10px] font-mono text-neutral-400">
          00:01:42 elapsed
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* patient utterance */}
        <div className="rounded-xl bg-neutral-50/60 border border-neutral-100 p-4 flex flex-col gap-3">
          <div>
            <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-neutral-400 mb-2">
              Patient · transcript
            </div>
            <p className="font-['Space_Grotesk'] text-lg md:text-xl leading-tight text-neutral-900">
              &ldquo;
              <TypingAnimation
                duration={55}
                delay={400}
                className="italic leading-tight"
                showCursor={false}
              >
                Honestly, I&rsquo;m fine. Sleeping well, mood is okay.
              </TypingAnimation>
              &rdquo;
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-neutral-400">
            <span className="whitespace-nowrap">matched minimization:</span>
            <span className="px-1 py-0.5 rounded bg-red-50 text-red-600 font-semibold whitespace-nowrap">
              i&rsquo;m fine
            </span>
            <span className="text-neutral-300 font-normal">·</span>
            <span className="px-1 py-0.5 rounded bg-red-50 text-red-600 font-semibold whitespace-nowrap">
              sleeping well
            </span>
          </div>
        </div>

        {/* biomarker lane */}
        <div className="rounded-xl bg-neutral-50/60 border border-neutral-100 p-4 flex flex-col">
          <div>
            <div className="flex items-center justify-between mb-3.5">
              <span className="text-[9px] font-bold uppercase tracking-[0.22em] text-neutral-500">
                Thymia biomarkers
              </span>
              <span className="text-[9px] font-mono text-neutral-400">60s window</span>
            </div>
            <div className="flex flex-col gap-3">
              {DEMO_BIOMARKERS.map((b, i) => (
                <motion.div
                  key={b.name}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.3 + i * 0.18, duration: 0.5, ease: "easeOut" }}
                >
                  <div className="flex justify-between text-[10px] font-mono mb-1">
                    <span className="text-neutral-600">{b.name}</span>
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
                        b.value > 0.7
                          ? "text-red-600"
                          : b.value > 0.5
                            ? "text-amber-600"
                            : "text-emerald-600"
                      )}
                    >
                      <NumberTicker
                        value={b.value}
                        decimalPlaces={2}
                        delay={0.4 + i * 0.2}
                        className={cn(
                          b.value > 0.7
                            ? "text-red-600"
                            : b.value > 0.5
                              ? "text-amber-600"
                              : "text-emerald-600"
                        )}
                      />
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-neutral-200/70 overflow-hidden">
                    <div
                      className={cn(
                        "tv-meter-fill h-full rounded-full",
                        b.value > 0.7
                          ? "bg-red-500"
                          : b.value > 0.5
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                      )}
                      style={
                        {
                          "--tv-to": `${Math.round(b.value * 100)}%`,
                          "--tv-delay": b.delay,
                        } as React.CSSProperties
                      }
                    />
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* concordance flag */}
      <div
        className="tv-flag-in mt-6 flex flex-col sm:flex-row items-start gap-3 sm:gap-4 rounded-xl border-l-2 border-red-500 bg-gradient-to-r from-red-50 via-red-50/60 to-transparent p-3.5 md:p-4"
        style={{ "--tv-delay": "2.4s" } as React.CSSProperties}
      >
        <div className="flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 border-b border-red-100/50 pb-2">
            <div className="flex items-center gap-2">
            <span className="text-[9px] font-bold tracking-[0.22em] text-red-600 uppercase md:p-[9px]">
  Concordance gap
</span>
              <span className="text-[9px] font-mono text-neutral-400">flag · 102.4s</span>
            </div>
            <span className="text-[9px] font-mono text-neutral-400">
              · Groq Llama-3.3 · 284 ms
            </span>
          </div>
    <p className="text-xs md:text-sm text-neutral-800 leading-relaxed md:p-[9px] bg-transparent md:bg-transparent">
  Patient self-reports positively but voice biomarkers indicate{" "}
  <span className="font-semibold text-red-700">sustained low mood</span>{" "}
  and{" "}
  <span className="font-semibold text-red-700">
    elevated sleep disturbance
  </span>{" "}
  in the preceding minute. Worth exploring.
</p>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Mode card                                                                  */
/* -------------------------------------------------------------------------- */

function ModeCard({
  kicker,
  title,
  description,
  href,
  cta,
  variant = "default",
  icon,
}: {
  kicker: string;
  title: string;
  description: string;
  href: string;
  cta: string;
  variant?: "default" | "primary";
  icon: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group relative flex flex-col justify-between rounded-2xl border p-6 md:p-7 transition-all duration-300 h-full",
        "hover:-translate-y-0.5",
        variant === "primary"
          ? "bg-neutral-950 text-white border-neutral-900 hover:shadow-[0_30px_60px_-30px_rgba(249,115,22,0.55)]"
          : "bg-white text-neutral-900 border-neutral-200 hover:border-neutral-900"
      )}
    >
      <div>
        <div
          className={cn(
            "flex items-center justify-between",
            variant === "primary" ? "text-orange-400" : "text-orange-500"
          )}
        >
          <span className="text-[10px] font-bold tracking-[0.22em] uppercase">
            {kicker}
          </span>
          {icon}
        </div>
        <h3
          className={cn(
            "font-['Space_Grotesk'] text-2xl md:text-3xl font-bold tracking-tight mt-5",
            variant === "primary" ? "text-white" : "text-neutral-900"
          )}
        >
          {title}
        </h3>
        <p
          className={cn(
            "mt-3 text-sm leading-relaxed",
            variant === "primary" ? "text-neutral-400" : "text-neutral-500"
          )}
        >
          {description}
        </p>
      </div>

      <div
        className={cn(
          "mt-8 flex items-center gap-2 text-[11px] font-bold tracking-[0.2em] uppercase",
          variant === "primary" ? "text-orange-400" : "text-neutral-900"
        )}
      >
        {cta}
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          className="transition-transform duration-300 group-hover:translate-x-1"
        >
          <path
            d="M3 7h8m0 0L7 3m4 4l-4 4"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </Link>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

/* Partner monograms: geometric brand marks, not the actual logos */
function GeminiMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden className="text-blue-500">
      <path d="M14 3c0 6.075 4.925 11 11 11-6.075 0-11 4.925-11 11 0-6.075-4.925-11-11-11 6.075 0 11-4.925 11-11z" fill="currentColor" />
    </svg>
  );
}
function GroqMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden className="text-orange-500">
      <path d="M7 16l8-10h-6l5-4-8 10h6l-5 4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function HuggingFaceMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden className="text-yellow-500">
      <circle cx="14" cy="14" r="9" stroke="currentColor" strokeWidth="1.8" fill="none" />
      <circle cx="11" cy="12" r="1.2" fill="currentColor" />
      <circle cx="17" cy="12" r="1.2" fill="currentColor" />
      <path d="M10 16.5c1.5 2 6.5 2 8 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}
function NvidiaMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden className="text-emerald-500">
      <path d="M14 6c-4.4 0-8 3.6-8 8s3.6 8 8 8 8-3.6 8-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <path d="M10 14c0-2.2 1.8-4 4-4s4 1.8 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  );
}
function PostgresMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden className="text-indigo-500">
      <g stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round">
        <ellipse cx="14" cy="8" rx="6" ry="2.5" />
        <path d="M8 8v6c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V8" />
        <path d="M8 14v6c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-6" />
      </g>
    </svg>
  );
}
function NextMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      <g stroke="currentColor" strokeWidth="1.8" fill="none">
        <circle cx="14" cy="14" r="10" />
        <path d="M10 9v10M18 19L10 9" strokeLinecap="round" />
      </g>
    </svg>
  );
}

const PARTNERS: {
  name: string;
  role: string;
  Mark: () => React.JSX.Element;
}[] = [
  { name: "Google Gemini", role: "Gemini 2.0 Flash Live Voice Chat", Mark: GeminiMark },
  { name: "Groq Whisper", role: "Sub-second Whisper transcription", Mark: GroqMark },
  { name: "Hugging Face", role: "Wav2Vec2 voice emotion & VAD", Mark: HuggingFaceMark },
  { name: "NVIDIA NIM", role: "Llama-3 pre-screening summary & RAG", Mark: NvidiaMark },
  { name: "PostgreSQL", role: "pgvector patient history store", Mark: PostgresMark },
  { name: "Next.js", role: "Doctor decision workspace · App Router", Mark: NextMark },
];

/* -------------------------------------------------------------------------- */
/* Team Slider Components                                                     */
/* -------------------------------------------------------------------------- */

const TEAM_MEMBERS = [
  {
    name: "Sudhanshu Kumar",
    role: "Full Stack Dev & UI/UX",
    image: "/images/team/1.jpeg",
    initials: "SK",
    bg: "#e95f2a",
  },
  {
    name: "Himanshu Kumar",
    role: "PPT and Documentation",
    image: "/images/team/4.jpeg",
    initials: "HK",
  },
  {
    name: "Samir Kumar",
    role: "PPT and Documentation",
    image: "/images/team/2.jpeg",
    initials: "SK",
  },
  {
    name: "Deepali Kumari",
    role: "Not Decided",
    image: "",
    initials: "DK",
  },
  {
    name: "Kanak Tiwari",
    role: "Not Decided",
    image: "",
    initials: "KT",
  },
  {
    name: "Khusi Kumari",
    role: "Not Decided",
    image: "",
    initials: "KK",
  },
];

function TeamMemberCard({ member }: { member: typeof TEAM_MEMBERS[0] }) {
  const [imageError, setImageError] = useState(false);
  const hasImage = !!member.image && !imageError;

  return (
    <div className="flex-none w-64 md:w-72 rounded-2xl border border-neutral-200 bg-white p-4 shadow-[0_1px_0_rgba(0,0,0,0.04)] overflow-hidden transition-all duration-300 hover:border-neutral-900 hover:shadow-md">
      <div 
        className="relative aspect-[4/5] w-full rounded-xl overflow-hidden flex items-center justify-center group mb-4"
        style={{ backgroundColor: member.bg || "#0a0a0a" }}
      >
        {/* Skeleton / No Profile Image Placeholder */}
        {!hasImage && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-neutral-950 p-4">
            {/* Grid Pattern Background */}
            <DotPattern
              className="text-neutral-800 opacity-40 [mask-image:radial-gradient(ellipse_at_center,white_30%,transparent_75%)]"
              width={12}
              height={12}
              cr={0.8}
            />
            {/* SVG Profile Skeleton */}
            <div className="relative flex items-center justify-center h-20 w-20 rounded-full bg-neutral-900 border border-neutral-800 text-neutral-500 shadow-inner mb-3">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="opacity-80">
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <div className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-neutral-950 border border-neutral-800 font-['Space_Grotesk'] text-[10px] font-bold text-orange-500">
                {member.initials}
              </div>
            </div>
            <span className="text-[9px] font-mono text-neutral-500 uppercase tracking-widest">
              Profile Skeleton
            </span>
          </div>
        )}

        {/* Member profile image */}
        {!!member.image && !imageError && (
          <img
            src={member.image}
            alt={member.name}
            onError={() => setImageError(true)}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        )}
      </div>

      <div className="flex flex-col">
        <span className="font-['Space_Grotesk'] text-lg font-bold tracking-tight text-neutral-900">
          {member.name}
        </span>
        <span className="text-xs font-semibold text-orange-500 mt-0.5">
          {member.role}
        </span>
      </div>
    </div>
  );
}

export default function HealthHiveLanding() {
  const { isInstallable, isIos, isStandalone } = usePwaInstall();
  const showInstallBtn = !isStandalone;

  const handleInstallClick = () => {
    window.dispatchEvent(new CustomEvent("show-pwa-install-prompt"));
  };

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [aadhaarID, setAadhaarID] = useState("");
  const [aadhaarHistories, setAadhaarHistories] = useState<any[]>([]);
  const [aadhaarLoading, setAadhaarLoading] = useState(false);
  const [aadhaarError, setAadhaarError] = useState<string | null>(null);

  const teamSliderRef = useRef<HTMLDivElement>(null);

  const scrollTeam = (direction: "left" | "right") => {
    if (teamSliderRef.current) {
      const { scrollLeft, clientWidth } = teamSliderRef.current;
      const scrollAmount = clientWidth * 0.75;
      teamSliderRef.current.scrollTo({
        left: direction === "left" ? scrollLeft - scrollAmount : scrollLeft + scrollAmount,
        behavior: "smooth",
      });
    }
  };

  const handleAadhaarLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAadhaarLoading(true);
    setAadhaarError(null);
    setAadhaarHistories([]);

    try {
      const res = await fetch(`${BACKEND_HTTP}/api/auth/aadhaar-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aadhaar_id: aadhaarID }),
      });

      if (!res.ok) throw new Error("Profile lookup failed or invalid Aadhaar ID");
      const data = await res.json();
      if (!data || data.length === 0) {
        throw new Error("No health history profiles found for this Aadhaar ID.");
      }
      setAadhaarHistories(data);
    } catch (err: any) {
      setAadhaarError(err.message);
    } finally {
      setAadhaarLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-neutral-900 font-sans flex flex-col">
      {/* ------------------------------------------------------------------ */}
      {/* ------------------------------------------------------------------ */}
      {/* Top bar                                                            */}
      {/* ------------------------------------------------------------------ */}
      <header className="sticky top-0 z-50 flex items-center justify-between px-6 md:px-10 py-5 border-b border-neutral-100 bg-white/95 backdrop-blur-md">
        <Link
          href="/"
          className="flex items-center gap-2 font-['Space_Grotesk'] text-[17px] font-bold tracking-tight"
        >
          <img
            src="/images/logo/logo.jpeg"
            alt="TrueVoice Logo"
            className="h-6 w-6 rounded-md object-cover shrink-0"
          />
          <span className="text-orange-500 ml-1">TRUE</span>
          <span className="text-neutral-900 -ml-1">VOICE</span>
        </Link>

        <nav className="hidden md:flex items-center gap-4 md:gap-8 text-[10px] md:text-[11px] font-bold uppercase tracking-[0.22em]">
          <a href="#patient-portal" className="text-neutral-500 hover:text-neutral-900 transition-colors">
            Patient Portal
          </a>
          <Link href="/login" className="text-neutral-500 hover:text-neutral-900 transition-colors">
            Doctor Portal
          </Link>
          {showInstallBtn && (
            <button
              onClick={handleInstallClick}
              className="text-orange-500 hover:text-orange-600 transition-colors cursor-pointer font-bold uppercase tracking-[0.22em]"
            >
              Install App
            </button>
          )}
        </nav>

        {/* Mobile Hamburger Button */}
        <button
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          className="md:hidden p-2 text-neutral-600 hover:text-neutral-900 focus:outline-none cursor-pointer"
          aria-label="Toggle menu"
        >
          {isMobileMenuOpen ? (
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          ) : (
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          )}
        </button>

        <div className="hidden md:flex items-center gap-2 rounded-full border border-neutral-200 bg-white/70 px-3 py-1">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 tv-pulse-dot" />
          <span className="text-[10px] font-mono text-neutral-500">
            pipeline online
          </span>
        </div>

        {/* Mobile Dropdown Menu */}
        {isMobileMenuOpen && (
          <div className="absolute top-full left-0 right-0 bg-white border-b border-neutral-100 shadow-lg md:hidden flex flex-col px-6 py-4 gap-1 text-[11px] uppercase tracking-widest font-bold text-neutral-500 z-40 animate-in fade-in slide-in-from-top-2 duration-200">
            <a 
              href="#patient-portal" 
              onClick={() => setIsMobileMenuOpen(false)}
              className="hover:text-orange-500 transition-colors py-3 border-b border-neutral-50"
            >
              Patient Portal
            </a>
            <Link 
              href="/login" 
              onClick={() => setIsMobileMenuOpen(false)}
              className="hover:text-orange-500 transition-colors py-3 border-b border-neutral-50"
            >
              Doctor Portal
            </Link>
            {showInstallBtn && (
              <button
                onClick={() => {
                  handleInstallClick();
                  setIsMobileMenuOpen(false);
                }}
                className="text-orange-500 hover:text-orange-600 transition-colors cursor-pointer font-bold uppercase tracking-widest text-[11px] text-left py-3"
              >
                Install App
              </button>
            )}
          </div>
        )}
      </header>

      {/* ------------------------------------------------------------------ */}
      {/* Hero                                                               */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative flex-1 overflow-hidden">
        <DotPattern
          className={cn(
            "[mask-image:radial-gradient(ellipse_at_center,white_30%,transparent_75%)]",
            "text-neutral-200/70"
          )}
          width={22}
          height={22}
          cr={0.9}
        />

        <div className="relative max-w-6xl mx-auto px-6 md:px-10 pt-14 md:pt-20 pb-10">
          {/* kicker */}
          <BlurFade delay={0.05} className="flex justify-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white/70 px-3.5 py-1.5 backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-500 tv-pulse-dot" />
              <span className="text-[10px] font-bold tracking-[0.25em] uppercase text-neutral-600">
                Clinical voice & multi-modal pre-screening
              </span>
            </div>
          </BlurFade>

          {/* wordmark */}
          <div className="mt-8">
            <Wordmark />
          </div>

          {/* headline */}
          <BlurFade delay={0.3}>
            <p className="mt-8 text-center font-['Space_Grotesk'] text-2xl md:text-4xl font-medium tracking-tight text-neutral-900">
              Voice AI Pre-Screening &{" "}
              <span className="italic font-bold text-orange-500">
                Clinical Intelligence.
              </span>
            </p>
          </BlurFade>

          {/* sub */}
          <BlurFade delay={0.45}>
            <p className="mt-5 mx-auto max-w-2xl text-center text-[15px] md:text-base leading-relaxed text-neutral-500">
              A real-time clinical surface for GPs. We capture raw voice at 16 kHz, run medical STT and voice biomarkers in parallel, and flag the gap between what the patient says and what their voice reveals, with evidence, on a one-page report.
            </p>
          </BlurFade>

          {/* CTAs */}
          <BlurFade delay={0.6}>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              {showInstallBtn ? (
                <ShimmerButton
                  onClick={handleInstallClick}
                  background="linear-gradient(135deg,#f97316 0%,#ea580c 100%)"
                  shimmerColor="#fff"
                  shimmerDuration="2.6s"
                  borderRadius="10px"
                  className="px-6 py-3.5 text-[12px] font-bold uppercase tracking-[0.22em] shadow-[0_10px_30px_-10px_rgba(249,115,22,0.7)] cursor-pointer"
                >
                  Install App
                </ShimmerButton>
              ) : (
                <a href="#patient-portal">
                  <ShimmerButton
                    background="linear-gradient(135deg,#f97316 0%,#ea580c 100%)"
                    shimmerColor="#fff"
                    shimmerDuration="2.6s"
                    borderRadius="10px"
                    className="px-6 py-3.5 text-[12px] font-bold uppercase tracking-[0.22em] shadow-[0_10px_30px_-10px_rgba(249,115,22,0.7)] cursor-pointer"
                  >
                    Patient Portal
                  </ShimmerButton>
                </a>
              )}
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-[10px] border border-neutral-900 bg-white px-6 py-3.5 text-[12px] font-bold uppercase tracking-[0.22em] text-neutral-900 transition-all hover:bg-neutral-900 hover:text-white"
              >
                Doctor Dashboard
                <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                  <path
                    d="M3 6.5h7m0 0L6.5 3m3.5 3.5L6.5 10"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
            </div>
          </BlurFade>

          {/* waveform */}
          <BlurFade delay={0.8}>
            <div className="relative mt-14 mx-auto max-w-3xl w-full overflow-hidden">
              <Waveform bars={56} />
              <div className="mt-3 flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.22em] text-neutral-400">
                <span>48 kHz input · decimation & VAD active</span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1 w-1 rounded-full bg-orange-500" /> capture
                  active
                </span>
                <span>mono pcm16</span>
              </div>
            </div>
          </BlurFade>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Live demo card                                                     */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative bg-neutral-50/70 border-y border-neutral-100">
        <div className="max-w-6xl mx-auto px-6 md:px-10 py-16 md:py-20">
          <BlurFade inView delay={0.05}>
            <div className="flex items-end justify-between mb-8 flex-wrap gap-4">
              <div>
                <div className="text-[10px] font-bold tracking-[0.25em] uppercase text-orange-500 mb-2">
                  · The moment we catch
                </div>
                <h2 className="font-['Space_Grotesk'] text-3xl md:text-5xl font-bold tracking-tight">
                  A live concordance gap,
                  <br />
                  <span className="text-neutral-400">captured in under a second.</span>
                </h2>
              </div>
              <p className="max-w-sm text-sm leading-relaxed text-neutral-500">
                Below is a reconstruction from a real session: a minimization phrase
                meets voice biomarkers already breaching threshold. The GP sees the
                flag before the next sentence.
              </p>
            </div>
          </BlurFade>

          <BlurFade inView delay={0.15}>
            <DemoCard />
          </BlurFade>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Stats                                                              */}
      {/* ------------------------------------------------------------------ */}
      <section className="max-w-6xl mx-auto px-6 md:px-10 py-16 md:py-20">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-8 items-stretch">
          {[
            {
              value: 2,
              suffix: ".0 Flash",
              label: "Conversational Voice AI",
              note: "Gemini Live bidirectional WS",
            },
            {
              value: 250,
              suffix: " ms",
              label: "VAD Latency",
              note: "WebRTC chunk segmentation",
            },
            {
              value: 100,
              suffix: "%",
              label: "Secure Aadhaar Consent",
              note: "Patient-controlled token access",
            },
            {
              value: 3,
              suffix: " models",
              label: "Biomarker models",
              note: "Gemini Live · Wav2Vec2 · NIM",
            },
            {
              value: 13,
              suffix: " region",
              label: "Multi-lingual pre-screening",
              note: "Hindi, Marathi, Punjabi & more",
            },
            {
              value: 1,
              suffix: " page",
              label: "NVIDIA Clinical Summary",
              note: "Llama-3 RAG over timeline logs",
            },
            {
              value: 16,
              suffix: " kHz",
              label: "Raw audio fidelity",
              note: "vs 8 kHz Opus voip",
            },
            {
              value: 284,
              suffix: " ms",
              label: "Llama-3.3 Inference",
              note: "Concordance analysis delay",
            },
          ].map((s, i) => (
            <BlurFade inView delay={0.05 * i} key={s.label} className="h-full">
              <div className="border-t border-neutral-900 pt-4 h-full flex flex-col justify-between">
                <div>
                  <div className="font-['Space_Grotesk'] text-4xl md:text-5xl font-bold tracking-tight flex items-baseline">
                    <NumberTicker
                      value={s.value}
                      className="text-neutral-900"
                      decimalPlaces={0}
                    />
                    <span className="text-orange-500">{s.suffix}</span>
                  </div>
                  <div className="mt-2 text-[11px] font-bold tracking-[0.22em] uppercase text-neutral-900">
                    {s.label}
                  </div>
                </div>
                <div className="mt-1 text-[10px] font-mono text-neutral-400">
                  {s.note}
                </div>
              </div>
            </BlurFade>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Consultation surfaces / modes                                     */}
      {/* ------------------------------------------------------------------ */}
      <section className="bg-neutral-50/70 border-y border-neutral-100">
        <div className="max-w-6xl mx-auto px-6 md:px-10 py-16 md:py-20">
          <BlurFade inView>
            <div className="max-w-2xl">
              <div className="text-[10px] font-bold tracking-[0.25em] uppercase text-orange-500 mb-2">
                · Application Portals
              </div>
              <h2 className="font-['Space_Grotesk'] text-3xl md:text-5xl font-bold tracking-tight">
                Two entry points.
                <br />
                <span className="text-neutral-400">
                  Connecting clinical needs in one click.
                </span>
              </h2>
            </div>
          </BlurFade>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto items-stretch">
            <BlurFade inView delay={0.1} className="h-full">
              <ModeCard
                kicker="01 · Patient Portal"
                title="Interactive Pre-screening"
                description="Patients complete voice-guided pre-consultations powered by Gemini Live in their regional language, and securely upload prescriptions, X-rays, or medical scans."
                href="#patient-portal"
                cta="Start Pre-Screening Checkup"
                variant="primary"
                icon={
                  <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden>
                    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    <circle cx="12" cy="7" r="4" stroke="currentColor" strokeWidth="1.6" />
                  </svg>
                }
              />
            </BlurFade>
            <BlurFade inView delay={0.2} className="h-full">
              <ModeCard
                kicker="02 · Doctor Workspace"
                title="Clinical Intelligence Portal"
                description="Doctors securely retrieve patient records via Aadhaar authorization to view timelines, analyze voice emotions and visual cues, prescribe medication, and generate NIM summaries."
                href="/login"
                cta="Enter Doctor Workspace"
                icon={
                  <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden>
                    <rect x="3" y="4" width="20" height="18" rx="2" stroke="currentColor" strokeWidth="1.6" />
                    <path d="M7 8h12M7 12h12M7 16h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                }
              />
            </BlurFade>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Pipeline partners                                                  */}
      {/* ------------------------------------------------------------------ */}
      <section className="max-w-6xl mx-auto px-6 md:px-10 py-16 md:py-20 w-full overflow-hidden">
        <BlurFade inView>
          <div className="flex items-center justify-between flex-wrap gap-4 w-full">
            <h2 className="font-['Space_Grotesk'] text-2xl md:text-3xl font-bold tracking-tight">
              Pre-screening pipeline
            </h2>
            <div className="w-full md:w-auto overflow-x-auto no-scrollbar py-2">
              <div className="flex items-center gap-2 whitespace-nowrap text-[9px] md:text-[10px] font-mono text-neutral-400 uppercase tracking-[0.18em]">
                <span className="px-1.5 py-0.5 rounded bg-neutral-50 border border-neutral-100 text-neutral-500">mic</span>
                <span className="text-neutral-300">&rarr;</span>
                <span className="px-1.5 py-0.5 rounded bg-neutral-50 border border-neutral-100 text-neutral-500">Gemini Live</span>
                <span className="text-neutral-300">&rarr;</span>
                <span className="px-1.5 py-0.5 rounded bg-neutral-50 border border-neutral-100 text-neutral-500">Wav2Vec2 Emotion</span>
                <span className="text-neutral-300">&rarr;</span>
                <span className="px-1.5 py-0.5 rounded bg-neutral-50 border border-neutral-100 text-neutral-500">Timeline Embeddings</span>
                <span className="text-neutral-300">&rarr;</span>
                <span className="px-1.5 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-neutral-600 font-semibold">NVIDIA NIM</span>
                <span className="text-neutral-300">&rarr;</span>
                <span className="px-1.5 py-0.5 rounded bg-orange-50 border border-orange-100 text-orange-600 font-semibold">Doctor Dashboard</span>
              </div>
            </div>
          </div>
        </BlurFade>

        <BlurFade inView delay={0.1}>
          <div className="relative mt-8 rounded-2xl border border-neutral-200 bg-white overflow-hidden">
            <Marquee
              pauseOnHover
              className="[--duration:40s] [--gap:2.5rem] py-6 [mask-image:linear-gradient(to_right,transparent,white_10%,white_90%,transparent)]"
            >
              {PARTNERS.map((p) => (
                <div
                  key={p.name}
                  className="group flex items-center gap-4 px-5 whitespace-nowrap"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-md border border-neutral-200 bg-neutral-50 text-neutral-900 transition-colors group-hover:text-orange-500 group-hover:border-orange-200 group-hover:bg-orange-50">
                    <p.Mark />
                  </span>
                  <div className="flex flex-col">
                    <span className="font-['Space_Grotesk'] text-lg font-bold tracking-tight text-neutral-900 leading-tight">
                      {p.name}
                    </span>
                    <span className="text-[10px] font-mono text-neutral-400 tracking-wide">
                      {p.role}
                    </span>
                  </div>
                </div>
              ))}
            </Marquee>
          </div>
        </BlurFade>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Closing CTA                                                        */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative bg-neutral-950 text-white overflow-hidden">
        <div className="absolute inset-0 opacity-[0.08]">
          <DotPattern className="text-white" />
        </div>

        {/* animated orange glow */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute -top-32 left-1/2 h-[480px] w-[480px] -translate-x-1/2 rounded-full bg-orange-500/25 blur-[120px]"
          animate={{ opacity: [0.5, 0.9, 0.5], scale: [1, 1.15, 1] }}
          transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        />

        <div className="relative max-w-4xl mx-auto px-6 md:px-10 py-20 md:py-28 text-center">
          <BlurFade inView>
            <p className="text-[10px] font-bold tracking-[0.25em] uppercase text-orange-400">
              · Ready for pre-screening
            </p>
          </BlurFade>
          <BlurFade inView delay={0.1}>
            <h2 className="mt-5 font-['Space_Grotesk'] text-4xl md:text-6xl font-bold tracking-tight leading-[1.05]">
              Secure Pre-Screening.
              <br />
              <span className="text-orange-500">Clinical Insights.</span>
            </h2>
          </BlurFade>
          <BlurFade inView delay={0.2}>
            <p className="mt-6 mx-auto max-w-lg text-neutral-400 text-[15px] leading-relaxed">
              Empowering patients to complete checkups in their preferred language. Providing doctors with deep voice and clinical summaries in one place.
            </p>
          </BlurFade>
          <BlurFade inView delay={0.3}>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <a href="#patient-portal">
                <ShimmerButton
                  background="#f97316"
                  shimmerColor="#fff"
                  shimmerDuration="2.6s"
                  borderRadius="10px"
                  className="px-7 py-4 text-[12px] font-bold uppercase tracking-[0.22em] cursor-pointer"
                >
                  Patient Checkup
                </ShimmerButton>
              </a>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-[10px] border border-white/20 bg-white/5 px-7 py-4 text-[12px] font-bold uppercase tracking-[0.22em] text-white transition-all hover:bg-white hover:text-neutral-950"
              >
                Doctor Portal
              </Link>
            </div>
          </BlurFade>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Team Members Slider                                                */}
      {/* ------------------------------------------------------------------ */}
      <section className="border-t border-neutral-100 bg-white py-16 md:py-20">
        <div className="max-w-6xl mx-auto px-6 md:px-10">
          <BlurFade inView>
            <div className="flex items-end justify-between mb-10 flex-wrap gap-4">
              <div>
                <div className="text-[10px] font-bold tracking-[0.25em] uppercase text-orange-500 mb-2">
                  · Team HealthHive
                </div>
                <h2 className="font-['Space_Grotesk'] text-3xl md:text-5xl font-bold tracking-tight">
                  Meet the minds
                  <br />
                  <span className="text-neutral-400">behind TrueVoice.</span>
                </h2>
              </div>
              
              {/* Controls */}
              <div className="flex gap-2">
                <button
                  onClick={() => scrollTeam("left")}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-900 hover:border-neutral-900 transition-colors cursor-pointer"
                  aria-label="Previous team member"
                >
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                    <path d="M11.25 13.5L6.75 9l4.5-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </button>
                <button
                  onClick={() => scrollTeam("right")}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-900 hover:border-neutral-900 transition-colors cursor-pointer"
                  aria-label="Next team member"
                >
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                    <path d="M6.75 13.5l4.5-4.5-4.5-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </button>
              </div>
            </div>
          </BlurFade>

          <BlurFade inView delay={0.1}>
            <div
              ref={teamSliderRef}
              className="flex gap-6 overflow-x-auto pb-6 scroll-smooth no-scrollbar"
              style={{
                scrollSnapType: "x mandatory",
                WebkitOverflowScrolling: "touch",
              }}
            >
              {TEAM_MEMBERS.map((member) => (
                <div key={member.name} style={{ scrollSnapAlign: "start" }}>
                  <TeamMemberCard member={member} />
                </div>
              ))}
            </div>
          </BlurFade>
        </div>
      </section>

      {/* Returning Patient Aadhaar Portal */}
      <section className="border-t border-neutral-100 bg-neutral-50/30 py-16 text-center">
        <div className="max-w-md mx-auto px-6">
          <h3 className="text-xl font-bold font-['Space_Grotesk'] mb-2">Returning Patients</h3>
          <p className="text-xs text-neutral-500 mb-6 leading-relaxed">
            Enter your Aadhaar ID to retrieve your patient profile, respond to access requests, and view your health history timelines.
          </p>

          <form onSubmit={handleAadhaarLogin} className="flex flex-col sm:flex-row gap-2 max-w-sm mx-auto mb-4">
            <input
              type="text"
              required
              value={aadhaarID}
              onChange={(e) => setAadhaarID(e.target.value)}
              placeholder="Enter Aadhaar Number (simulated)"
              className="flex-1 rounded-lg border border-neutral-200 px-3.5 py-1.5 text-xs bg-white focus:outline-none w-full"
            />
            <button
              type="submit"
              disabled={aadhaarLoading}
              className="rounded-lg bg-neutral-950 text-white px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider hover:bg-neutral-800 disabled:bg-neutral-300 transition-colors"
            >
              {aadhaarLoading ? "Searching..." : "Retrieve"}
            </button>
          </form>

          {aadhaarError && (
            <div className="text-xs text-red-500 font-semibold mb-4">{aadhaarError}</div>
          )}

          {aadhaarHistories.length > 0 && (
            <div className="border border-neutral-200/80 rounded-xl bg-white p-4 max-h-48 overflow-y-auto space-y-2 text-left">
              <span className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest block mb-2">
                Your Health Histories:
              </span>
              {aadhaarHistories.map((hist) => (
                <Link
                  key={hist.id}
                  href={`/pre-screening/${hist.patient_token}`}
                  className="block p-3 rounded-lg border border-neutral-100 hover:border-orange-500 hover:bg-orange-50/10 transition-colors"
                >
                  <div className="flex justify-between items-center text-xs">
                    <div>
                      <span className="font-bold text-neutral-800">{hist.patient_name}</span>
                      <span className="text-neutral-400 mx-1.5">|</span>
                      <span className="font-mono text-neutral-500 uppercase tracking-wider">{hist.condition_category}</span>
                    </div>
                    <span className="text-[10px] text-neutral-400">
                      {new Date(hist.last_update).toLocaleDateString()}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Footer                                                             */}
      {/* ------------------------------------------------------------------ */}
      <footer className="border-t border-neutral-100 px-6 md:px-10 py-8">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-left">
          <div className="flex items-center justify-center md:justify-start gap-2 font-['Space_Grotesk'] text-sm font-bold tracking-tight">
            <img
              src="/images/logo/logo.jpeg"
              alt="TrueVoice Logo"
              className="h-5 w-5 rounded object-cover shrink-0"
            />
            <span className="text-orange-500 ml-1">TRUE</span>
            <span className="text-neutral-900 -ml-1">VOICE</span>
          </div>
          <p className="text-[10px] font-mono uppercase tracking-[0.22em] text-neutral-400">
            Built for SIH 2025 · Voice AI Patient Pre-Screening & Doctor Assistance
          </p>
          <p className="text-[10px] font-mono uppercase tracking-[0.22em] text-neutral-400">
            Not a diagnostic device · research-grade signal
          </p>
        </div>
      </footer>
    </div>
  );
}
