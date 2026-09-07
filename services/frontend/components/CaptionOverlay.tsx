"use client";

import React, { useMemo } from "react";
import { DashboardEvent } from "@/lib/types";
import { getTranslatedCaption, SUPPORTED_LANGUAGES } from "@/lib/languages";
import { cn } from "@/lib/utils";

type Props = {
  enabled: boolean;
  events: DashboardEvent[];
  targetLanguage?: string;
  className?: string;
};

export default function CaptionOverlay({ enabled, events, targetLanguage = "hi", className }: Props) {
  if (!enabled) return null;

  const currentLangObj = useMemo(
    () => SUPPORTED_LANGUAGES.find((l) => l.code === targetLanguage) || SUPPORTED_LANGUAGES[0],
    [targetLanguage]
  );

  // Extract recent transcript events
  const recentTranscripts = useMemo(() => {
    const list: { role: string; text: string; translation?: string; isPartial: boolean }[] = [];
    
    const slice = events.slice(-15);
    for (const e of slice) {
      if (e.type === "transcript_final") {
        const text = e.text.trim();
        if (text) {
          const trans = (e as any).translation || getTranslatedCaption(text, targetLanguage);
          list.push({
            role: e.role === "clinician" ? "Doctor" : e.role === "patient" ? "Patient" : e.role,
            text: text,
            translation: trans,
            isPartial: false,
          });
        }
      } else if (e.type === "transcript_partial") {
        const text = e.text.trim();
        if (text) {
          const trans = (e as any).translation || getTranslatedCaption(text, targetLanguage);
          const lastIndex = list.findLastIndex(
            (item) => item.isPartial && item.role === (e.role === "clinician" ? "Doctor" : "Patient")
          );
          const item = {
            role: e.role === "clinician" ? "Doctor" : e.role === "patient" ? "Patient" : e.role,
            text: text,
            translation: trans,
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

    return list.slice(-2);
  }, [events, targetLanguage]);

  if (recentTranscripts.length === 0) {
    return (
      <div
        className={cn(
          "pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[90%] z-20 transition-all duration-300",
          className
        )}
      >
        <div className="rounded-xl border border-white/10 bg-black/80 backdrop-blur-md px-3.5 py-1.5 text-center shadow-lg">
          <p className="text-[10px] font-mono text-neutral-300 uppercase tracking-widest flex items-center justify-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-400 animate-ping" />
            <span>Captions Active ({currentLangObj.name} · {currentLangObj.nativeLabel})</span>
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
      <div className="rounded-xl border border-white/15 bg-black/85 backdrop-blur-md px-4 py-2.5 shadow-2xl space-y-2 text-left max-h-[140px] overflow-y-auto">
        {recentTranscripts.map((t, idx) => (
          <div key={idx} className="space-y-0.5 border-b border-white/10 last:border-b-0 pb-1.5 last:pb-0">
            {/* Speaker & Selected Language Label */}
            <div className="flex items-center justify-between gap-2 text-[9px] font-bold uppercase tracking-wider text-orange-400">
              <span className="flex items-center gap-1.5">
                <span>{t.role}:</span>
                {t.isPartial && <span className="text-[8px] text-neutral-400 italic">(speaking...)</span>}
              </span>
              <span className="text-[8px] font-mono text-neutral-400 lowercase font-normal">
                [{currentLangObj.nativeLabel}]
              </span>
            </div>

            {/* Original speech transcript */}
            <p className="text-xs sm:text-sm text-white font-medium leading-snug break-words">
              <span className="text-neutral-400 text-[10px] uppercase font-mono mr-1.5">Original:</span>
              &ldquo;{t.text}&rdquo;
            </p>

            {/* Translated caption in selected target language */}
            {t.translation && targetLanguage !== "en" && (
              <p className="text-xs sm:text-sm text-orange-300 font-semibold leading-snug break-words">
                <span className="text-orange-400/80 text-[10px] uppercase font-mono mr-1.5">
                  Caption ({currentLangObj.name}):
                </span>
                {t.translation}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
