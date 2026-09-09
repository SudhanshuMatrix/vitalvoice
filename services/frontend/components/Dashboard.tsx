"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { DotPattern } from "@/components/ui/dot-pattern";
import TranscriptLane from "./TranscriptLane";
import FlagCard from "./FlagCard";
import MicMeter from "./MicMeter";
import RoomTimer from "./RoomTimer";
import { ConcordanceFlag, DashboardEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  mode: "inperson" | "telehealth";
  events: DashboardEvent[];
  roomId?: string | null;
  startedAtMs?: number | null;
  localStream?: MediaStream | null;
  onEndConsultation: () => void;
  topRightSlot?: React.ReactNode;
  headerStatusSlot?: React.ReactNode;
};

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function StatusPip({
  label,
  active,
  tone = "emerald",
}: {
  label: string;
  active: boolean;
  tone?: "emerald" | "amber" | "red" | "neutral";
}) {
  const dot =
    !active
      ? "bg-neutral-300"
      : tone === "emerald"
      ? "bg-emerald-500"
      : tone === "amber"
      ? "bg-amber-500"
      : tone === "red"
      ? "bg-red-500"
      : "bg-neutral-500";
  return (
    <div className="flex items-center gap-1.5">
      <span className={cn("h-1.5 w-1.5 rounded-full", dot, active && "tv-pulse-dot")} />
      <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-neutral-500">
        {label}
      </span>
    </div>
  );
}

export default function Dashboard({
  mode,
  events,
  roomId,
  startedAtMs,
  localStream,
  onEndConsultation,
  topRightSlot,
  headerStatusSlot,
}: Props) {
  const now = useNow(1000);

  const flags = useMemo(
    () =>
      events
        .filter((e): e is ConcordanceFlag => e.type === "concordance_flag")
        .slice()
        .reverse(),
    [events]
  );

  const [flagFireKey, setFlagFireKey] = useState(0);
  const lastSeenFlagId = useRef<string | null>(null);
  useEffect(() => {
    const latest = flags[0];
    if (latest && latest.flag_id !== lastSeenFlagId.current) {
      lastSeenFlagId.current = latest.flag_id;
      setFlagFireKey((k) => k + 1);
    }
  }, [flags]);

  const lastTranscriptTs = useMemo(() => {
    let last = 0;
    for (const e of events) {
      if (e.type === "transcript_partial" || e.type === "transcript_final") {
        const t = (e as { ts_ms?: number; end_ms?: number }).ts_ms ?? (e as { end_ms?: number }).end_ms ?? 0;
        if (t > last) last = t;
      }
    }
    return last;
  }, [events]);

  const lastBiomarkerTs = useMemo(() => {
    let last = 0;
    for (const e of events) {
      if (
        e.type === "biomarker_progress" ||
        e.type === "biomarker_result" ||
        e.type === "psyche_update"
      ) {
        const t = (e as { ts_ms?: number }).ts_ms ?? 0;
        if (t > last) last = t;
      }
    }
    return last;
  }, [events]);

  const sessionMs = startedAtMs ? now - startedAtMs : 0;
  const sttActive = sessionMs - lastTranscriptTs < 10_000 && lastTranscriptTs > 0;

  return (
    <div className="h-[100dvh] max-h-[100dvh] w-screen flex flex-col bg-white text-neutral-900 relative overflow-hidden select-none">
      {/* Background texture */}
      <DotPattern
        className={cn(
          "[mask-image:radial-gradient(ellipse_at_top,white_30%,transparent_70%)]",
          "text-neutral-200/60"
        )}
        width={26}
        height={26}
        cr={0.8}
      />

      {/* Flag animation scanner */}
      <AnimatePresence>
        {flagFireKey > 0 && (
          <motion.div
            key={flagFireKey}
            className="pointer-events-none fixed inset-0 z-50"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.4, times: [0, 0.3, 1] }}
          >
            <motion.div
              className="absolute top-0 bottom-0 w-[40%] bg-gradient-to-r from-transparent via-red-500/18 to-transparent"
              initial={{ x: "-60%" }}
              animate={{ x: "160%" }}
              transition={{ duration: 1.2, ease: [0.4, 0, 0.6, 1] }}
            />
            <span className="absolute left-0 right-0 top-0 h-[2px] bg-red-500/80" />
            <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-red-500/80" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="relative z-40 border-b border-neutral-100 bg-white/80 backdrop-blur-sm shrink-0">
        <div className="flex items-center justify-between px-4 sm:px-8 py-3">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="flex items-center gap-2 font-['Space_Grotesk'] text-[15px] font-bold tracking-tight"
            >
              <span className="relative inline-block h-2 w-2 rounded-full bg-orange-500">
                <span className="absolute inset-0 rounded-full bg-orange-500 tv-pulse-dot" />
              </span>
              <span className="text-orange-500">VITAL</span>
              <span className="text-neutral-900 -ml-2">VOICE</span>
            </Link>
            <span className="hidden md:inline-block h-4 w-px bg-neutral-200" />
            <div className="hidden md:flex items-center gap-3">
              <span className="text-[10px] font-bold tracking-[0.25em] uppercase text-neutral-500">
                {mode === "inperson" ? "In-person" : "Telehealth"} · live
              </span>
              {roomId && (
                <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[10px] font-mono text-neutral-600">
                  room {roomId}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden md:flex items-center gap-4">
              <StatusPip label="Mic" active={!!localStream} />
              <StatusPip label="STT" active={sttActive} tone={sttActive ? "emerald" : "amber"} />
              {headerStatusSlot}
            </div>
            <div className="hidden sm:flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 py-1">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-60 tv-pulse-dot" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-red-500" />
              </span>
              <span className="text-[10px] font-mono text-neutral-600 tabular-nums">
                <RoomTimer startedAtMs={startedAtMs ?? null} />
              </span>
            </div>
            <button
              onClick={onEndConsultation}
              className="inline-flex items-center gap-2 rounded-[8px] bg-neutral-950 text-white px-3.5 py-1.5 sm:py-2 text-[10px] font-bold uppercase tracking-[0.22em] hover:bg-neutral-800 transition-colors"
            >
              End call
            </button>
          </div>
        </div>
      </header>

      {/* Main Grid (Strictly zero scrolling layout constraints) */}
      <main className="relative flex-1 grid grid-cols-1 lg:grid-cols-[260px_1fr_340px] xl:grid-cols-[280px_1fr_360px] min-h-0 min-w-0 overflow-hidden">
        {/* LEFT RAIL */}
        <aside className="hidden lg:flex border-r border-neutral-100 bg-neutral-50/50 px-4 py-5 flex-col gap-5 overflow-y-auto min-h-0">
          <section>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold tracking-[0.25em] uppercase text-neutral-500">
                Mic · ambient capture
              </span>
              <span className="text-[9px] font-mono text-neutral-400 uppercase tracking-[0.18em]">
                16 kHz
              </span>
            </div>
            <MicMeter stream={localStream ?? null} />
          </section>
        </aside>

        {/* CENTER — Transcript & Speech */}
        <section className="min-w-0 min-h-0 bg-white border-r border-neutral-100 flex flex-col overflow-hidden">
          <TranscriptLane events={events} />
        </section>

        {/* RIGHT RAIL — Video & Flags */}
        <aside className="bg-neutral-50/50 flex flex-col min-h-0 min-w-0 overflow-hidden">
          {topRightSlot && (
            <div className="flex-none border-b border-neutral-100 bg-white">
              {topRightSlot}
            </div>
          )}
          <div className="flex-1 min-h-0 overflow-y-auto">
            <header className="sticky top-0 z-10 bg-neutral-50/90 backdrop-blur-sm border-b border-neutral-100 px-4 py-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-bold tracking-[0.25em] uppercase text-orange-500">
                    · Concordance gaps
                  </div>
                  <div className="mt-0.5 font-['Space_Grotesk'] text-lg font-bold tracking-tight">
                    {flags.length === 0 ? (
                      <span className="text-neutral-400">Aligned</span>
                    ) : (
                      <span className="tabular-nums">
                        {flags.length}{" "}
                        <span className="text-neutral-400 text-sm font-medium">
                          gap{flags.length === 1 ? "" : "s"}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </header>

            <div className="p-3 flex flex-col gap-3">
              {flags.length === 0 ? (
                <EmptyFlagState />
              ) : (
                flags.map((f, i) => (
                  <FlagCard
                    key={f.flag_id}
                    flag={f}
                    fresh={i === 0}
                    index={flags.length - 1 - i}
                  />
                ))
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* Footer telemetry */}
      <footer className="relative z-30 border-t border-neutral-100 bg-white/80 backdrop-blur-sm px-4 sm:px-8 py-1.5 flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.22em] text-neutral-400 shrink-0">
        <div className="flex items-center gap-4">
          <span>mic → 16 khz pcm</span>
          <span className="text-neutral-200">/</span>
          <span>stt ingress</span>
        </div>
        <div className="flex items-center gap-3">
          <span>{events.length} events</span>
        </div>
      </footer>
    </div>
  );
}

function EmptyFlagState() {
  return (
    <div className="relative rounded-xl border border-dashed border-neutral-200 bg-white px-4 py-6 text-center overflow-hidden">
      <div className="relative z-10">
        <div className="text-[10px] font-bold tracking-[0.25em] uppercase text-neutral-400">
          · Awaiting signal
        </div>
        <p className="mt-2 text-xs text-neutral-500 leading-relaxed max-w-[220px] mx-auto">
          We fire a flag when a minimization phrase meets breaching biomarkers.
        </p>
      </div>
    </div>
  );
}
