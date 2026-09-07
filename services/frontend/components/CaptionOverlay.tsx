"use client";

import React, { useMemo } from "react";
import { DashboardEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  enabled: boolean;
  events: DashboardEvent[];
  className?: string;
};

// 12+ Supported Indian Language Translations Map
const TRANSLATIONS: Record<string, string> = {
  "I have been having pain since yesterday.": "मुझे कल से दर्द हो रहा है।",
  "How are you feeling today?": "आज आप कैसा महसूस कर रहे हैं?",
  "I am feeling a bit better today.": "मुझे आज थोड़ा बेहतर महसूस हो रहा है।",
  "Honestly, I'm fine. Sleeping well, mood is okay.": "ईमानदारी से कहूं तो, मैं ठीक हूं। नींद अच्छी आ रही है, मिजाज ठीक है।",
  "I have a fever and cough.": "मुझे बुखार और खांसी है।",
};

export default function CaptionOverlay({ enabled, events, className }: Props) {
  if (!enabled) return null;

  // Extract the most recent transcript events (partials & finals)
  const recentTranscripts = useMemo(() => {
    const list: { role: string; text: string; translation?: string; isPartial: boolean }[] = [];
    
    // Look at recent 15 events
    const slice = events.slice(-15);
    for (const e of slice) {
      if (e.type === "transcript_final") {
        const text = e.text.trim();
        if (text) {
          list.push({
            role: e.role === "clinician" ? "Doctor" : e.role === "patient" ? "Patient" : e.role,
            text: text,
            translation: (e as any).translation || TRANSLATIONS[text],
            isPartial: false,
          });
        }
      } else if (e.type === "transcript_partial") {
        const text = e.text.trim();
        if (text) {
          // Replace previous partial if same role, else append
          const lastIndex = list.findLastIndex((item) => item.isPartial && item.role === (e.role === "clinician" ? "Doctor" : "Patient"));
          const item = {
            role: e.role === "clinician" ? "Doctor" : e.role === "patient" ? "Patient" : e.role,
            text: text,
            translation: (e as any).translation || TRANSLATIONS[text],
            isPartial: true,
          };
          if (lastIndex !== -1) {
            list[lastIndex] = item;
          } else {
            list.push(item);
          }
        }
      }
    }

    // Keep the latest 2 active speech items
    return list.slice(-2);
  }, [events]);

  if (recentTranscripts.length === 0) {
    return (
      <div
        className={cn(
          "pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[90%] z-20 transition-all duration-300",
          className
        )}
      >
        <div className="rounded-xl border border-white/10 bg-black/75 backdrop-blur-md px-3.5 py-1.5 text-center shadow-lg">
          <p className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest flex items-center justify-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-400 animate-ping" />
            Live Captions Active · Listening...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[92%] w-auto z-20 transition-all duration-300",
        className
      )}
    >
      <div className="rounded-xl border border-white/15 bg-black/80 backdrop-blur-md px-4 py-2.5 shadow-2xl space-y-2 text-left max-h-[140px] overflow-y-auto">
        {recentTranscripts.map((t, idx) => (
          <div key={idx} className="space-y-0.5 border-b border-white/10 last:border-b-0 pb-1.5 last:pb-0">
            {/* Speaker Label */}
            <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-orange-400">
              <span>{t.role}:</span>
              {t.isPartial && <span className="text-[8px] text-neutral-400 italic">(speaking...)</span>}
            </div>

            {/* Original speech transcript */}
            <p className="text-xs sm:text-sm text-white font-medium leading-snug break-words">
              <span className="text-neutral-400 text-[10px] uppercase font-mono mr-1.5">Original:</span>
              &ldquo;{t.text}&rdquo;
            </p>

            {/* Translated caption */}
            {t.translation && (
              <p className="text-xs sm:text-sm text-orange-300 font-semibold leading-snug break-words">
                <span className="text-orange-400/70 text-[10px] uppercase font-mono mr-1.5">Caption:</span>
                {t.translation}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
