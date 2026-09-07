"use client";

import React from "react";
import LanguageSelector from "./LanguageSelector";
import { cn } from "@/lib/utils";

type Props = {
  micOn: boolean;
  camOn: boolean;
  camAvailable: boolean;
  lowInternet?: boolean;
  captionsOn?: boolean;
  selectedLanguage?: string;
  participantCount?: number;
  maxParticipants?: number;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleLowInternet?: () => void;
  onToggleCaptions?: () => void;
  onSelectLanguage?: (code: string) => void;
  onInvite?: () => void;
  onLeave?: () => void;
  leaveLabel?: string;
  showLeave?: boolean;
  compact?: boolean;
  className?: string;
};

export default function MeetingControls({
  micOn,
  camOn,
  camAvailable,
  lowInternet = false,
  captionsOn = false,
  selectedLanguage = "hi",
  participantCount = 1,
  maxParticipants = 4,
  onToggleMic,
  onToggleCam,
  onToggleLowInternet,
  onToggleCaptions,
  onSelectLanguage,
  onInvite,
  onLeave,
  leaveLabel = "Leave",
  showLeave = true,
  compact = false,
  className,
}: Props) {
  const size = compact ? "h-9 min-w-[36px] px-2.5" : "h-11 min-w-[44px] px-3";
  const iconSize = compact ? 16 : 18;

  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 rounded-full border border-white/10 bg-black/75 backdrop-blur-md px-2.5 py-1.5 shadow-2xl max-w-full overflow-x-auto",
        className
      )}
    >
      {/* Microphone button */}
      <PillButton
        active={micOn}
        onClick={onToggleMic}
        sizeClass={size}
        title={micOn ? "Mute microphone" : "Unmute microphone"}
      >
        {micOn ? <MicIcon size={iconSize} /> : <MicOffIcon size={iconSize} />}
      </PillButton>

      {/* Camera button */}
      <PillButton
        active={camOn && !lowInternet}
        disabled={!camAvailable || lowInternet}
        onClick={onToggleCam}
        sizeClass={size}
        title={
          !camAvailable
            ? "No camera available"
            : lowInternet
            ? "Camera disabled in Low Internet mode"
            : camOn
            ? "Turn off camera"
            : "Turn on camera"
        }
      >
        {camOn && !lowInternet ? <CamIcon size={iconSize} /> : <CamOffIcon size={iconSize} />}
      </PillButton>

      {/* CC Captions button */}
      {onToggleCaptions && (
        <button
          type="button"
          onClick={onToggleCaptions}
          aria-pressed={captionsOn}
          title={captionsOn ? "Turn off captions" : "Turn on captions"}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full font-mono text-[10px] font-bold uppercase tracking-wider transition-all select-none cursor-pointer",
            size,
            captionsOn
              ? "bg-orange-500 text-black shadow-[0_0_12px_rgba(249,115,22,0.4)] hover:bg-orange-400"
              : "bg-white/10 text-neutral-300 hover:bg-white/15 hover:text-white"
          )}
        >
          <CCIcon size={iconSize} />
          <span className="whitespace-nowrap">
            {captionsOn ? "CC Captions ✓" : "CC Captions"}
          </span>
        </button>
      )}

      {/* Language Selector */}
      {onSelectLanguage && (
        <LanguageSelector
          selectedLanguage={selectedLanguage}
          onSelectLanguage={onSelectLanguage}
          compact={compact}
        />
      )}

      {/* Invite button */}
      {onInvite && (
        <button
          type="button"
          onClick={onInvite}
          title={participantCount >= maxParticipants ? "Call is full (4/4)" : "Invite people to this call"}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all select-none cursor-pointer",
            size,
            participantCount >= maxParticipants
              ? "bg-neutral-800 text-neutral-400 cursor-default"
              : "bg-white/10 text-neutral-200 hover:bg-white/20 hover:text-white"
          )}
        >
          <InviteIcon size={iconSize} />
          <span className="hidden xs:inline sm:inline">Invite</span>
          <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-mono text-white">
            {participantCount}/{maxParticipants}
          </span>
        </button>
      )}

      {/* Low Internet button */}
      {onToggleLowInternet && (
        <PillButton
          active={!lowInternet}
          onClick={onToggleLowInternet}
          sizeClass={size}
          title={lowInternet ? "Disable Low Internet mode" : "Enable Low Internet mode"}
        >
          <LowInternetIcon size={iconSize} />
        </PillButton>
      )}

      {/* Leave button */}
      {showLeave && onLeave && (
        <button
          type="button"
          onClick={onLeave}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3.5 text-[10px] font-bold uppercase tracking-wider text-white hover:bg-red-500 transition-colors select-none cursor-pointer",
            compact ? "h-9" : "h-11"
          )}
        >
          <HangupIcon size={iconSize} />
          <span className="hidden sm:inline">{leaveLabel}</span>
        </button>
      )}
    </div>
  );
}

function PillButton({
  active,
  disabled,
  onClick,
  sizeClass,
  title,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  sizeClass: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center justify-center rounded-full transition-colors select-none cursor-pointer",
        sizeClass,
        disabled
          ? "bg-neutral-800 text-neutral-600 cursor-not-allowed"
          : active
          ? "bg-white/10 text-white hover:bg-white/15"
          : "bg-red-600 text-white hover:bg-red-500"
      )}
    >
      {children}
    </button>
  );
}

function MicIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 2a3 3 0 00-3 3v6a3 3 0 006 0V5a3 3 0 00-3-3z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M19 11v1a7 7 0 01-14 0v-1M12 19v3M8 22h8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MicOffIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 3l18 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M15 9.35V5a3 3 0 00-5.94-.6M9 9v2a3 3 0 004.5 2.6M19 11v1a7 7 0 01-11.2 5.6M12 19v3M8 22h8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CamIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="6" width="13" height="12" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M16 10l5-3v10l-5-3" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function CamOffIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 3l18 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M16 10l5-3v10l-5-3M5 6h9a2 2 0 012 2v8M5 6a2 2 0 00-2 2v8a2 2 0 002 2h9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CCIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7 15V9h2.5a1.5 1.5 0 010 3H8m0 0h1.5a1.5 1.5 0 010 3H7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M14.5 15V9H17a1.5 1.5 0 010 3h-1.5m0 0H17a1.5 1.5 0 010 3h-2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function InviteIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="8.5" cy="7" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path d="M20 8v6M23 11h-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function HangupIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M3 11c6-6 12-6 18 0l-2.5 2.5a1 1 0 01-1.3.1L15 12a1 1 0 01-.3-.9L15 9a14 14 0 00-6 0l.3 2.1a1 1 0 01-.3.9L6.8 13.6a1 1 0 01-1.3-.1L3 11z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LowInternetIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 20h.01M8 16a5 5 0 018 0M5 12a9 9 0 0114 0M2 8a13 13 0 0120 0"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
