"use client";

import React, { useState, useRef, useEffect } from "react";
import { SUPPORTED_LANGUAGES, LanguageOption } from "@/lib/languages";
import { cn } from "@/lib/utils";

type Props = {
  selectedLanguage: string;
  onSelectLanguage: (code: string) => void;
  className?: string;
  compact?: boolean;
};

export default function LanguageSelector({
  selectedLanguage,
  onSelectLanguage,
  className,
  compact = false,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const currentLang =
    SUPPORTED_LANGUAGES.find((l) => l.code === selectedLanguage) || SUPPORTED_LANGUAGES[0];

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div ref={dropdownRef} className={cn("relative inline-block text-left select-none", className)}>
      {/* Trigger Pill */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title="Select Caption Language"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/60 backdrop-blur-md font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-200 hover:text-white hover:bg-white/10 transition-all cursor-pointer",
          compact ? "h-9 px-2.5" : "h-11 px-3"
        )}
      >
        <GlobeIcon size={compact ? 14 : 16} />
        <span className="max-w-[90px] sm:max-w-[120px] truncate">
          {currentLang.name}
        </span>
        <svg
          className={cn("w-3 h-3 text-neutral-400 transition-transform duration-200", isOpen && "rotate-180")}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute right-0 bottom-full mb-2 w-56 rounded-2xl border border-white/15 bg-neutral-900/95 backdrop-blur-xl p-1.5 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150 max-h-64 overflow-y-auto">
          <div className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-neutral-400 border-b border-white/10 mb-1">
            Select Caption Language (12+ Indian)
          </div>
          <div className="space-y-0.5">
            {SUPPORTED_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => {
                  onSelectLanguage(lang.code);
                  setIsOpen(false);
                }}
                className={cn(
                  "w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-all text-left cursor-pointer",
                  selectedLanguage === lang.code
                    ? "bg-orange-500 text-black font-bold"
                    : "text-neutral-300 hover:bg-white/10 hover:text-white"
                )}
              >
                <span className="truncate">{lang.name}</span>
                <span className="text-[10px] font-mono opacity-80 shrink-0 ml-2">
                  {lang.nativeLabel}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function GlobeIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="text-orange-400 shrink-0" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.6 9h16.8M3.6 15h16.8" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 3a15.3 15.3 0 014 9 15.3 15.3 0 01-4 9 15.3 15.3 0 01-4-9 15.3 15.3 0 014-9z" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
