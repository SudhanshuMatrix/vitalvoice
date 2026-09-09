"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  participantCount: number;
  maxParticipants?: number;
};

export default function InviteModal({
  isOpen,
  onClose,
  roomId,
  participantCount,
  maxParticipants = 4,
}: Props) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  // Build secure shareable URL without any patient or medical details
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const shareUrl = `${origin}/call/${encodeURIComponent(roomId)}`;

  const isFull = participantCount >= maxParticipants;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
      const input = document.getElementById("share-link-input") as HTMLInputElement;
      if (input) {
        input.select();
        document.execCommand("copy");
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Join VITALVOICE Consultation Call",
          text: `Join the VITALVOICE video consultation (Room ${roomId}):`,
          url: shareUrl,
        });
      } catch {}
    } else {
      handleCopy();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      {/* Backdrop click to close */}
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-md bg-neutral-900 border border-white/10 rounded-2xl p-6 shadow-2xl text-white space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-orange-500 tv-pulse-dot" />
            <h3 className="font-['Space_Grotesk'] text-lg font-bold tracking-tight">
              Invite people to this call
            </h3>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-neutral-400 hover:text-white transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Capacity Warning if full */}
        {isFull ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-left">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400 mb-1">
              This call is full.
            </p>
            <p className="text-xs text-amber-200 leading-relaxed">
              The maximum number of participants is {maxParticipants}. Someone must leave before a new participant can join.
            </p>
          </div>
        ) : (
          <p className="text-xs text-neutral-400 leading-relaxed">
            Share this link with anyone you want to join this medical consultation. Up to 4 active participants are supported.
          </p>
        )}

        {/* Share Link Box */}
        <div className="space-y-2">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
            Share this link:
          </label>
          <div className="flex items-center gap-2 bg-black/60 border border-white/10 rounded-xl p-2">
            <input
              id="share-link-input"
              type="text"
              readOnly
              value={shareUrl}
              className="flex-1 bg-transparent px-2 text-xs font-mono text-orange-400 focus:outline-none select-all overflow-hidden text-ellipsis"
            />
            <button
              onClick={handleCopy}
              className={cn(
                "px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all shrink-0",
                copied
                  ? "bg-emerald-500 text-black"
                  : "bg-orange-500 text-black hover:bg-orange-400"
              )}
            >
              {copied ? "Copied!" : "Copy Link"}
            </button>
            {typeof navigator !== "undefined" && "share" in navigator && (
              <button
                onClick={handleShare}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider bg-white/10 text-white hover:bg-white/20 transition-all shrink-0"
              >
                Share
              </button>
            )}
          </div>
        </div>

        {/* Participant Count Footer */}
        <div className="flex items-center justify-between border-t border-white/5 pt-4 text-xs font-mono">
          <span className="text-neutral-500">Active Participants</span>
          <span
            className={cn(
              "font-bold px-2 py-0.5 rounded-full text-[11px]",
              isFull
                ? "bg-red-500/20 text-red-400 border border-red-500/30"
                : "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
            )}
          >
            {participantCount} / {maxParticipants} participants
          </span>
        </div>
      </div>
    </div>
  );
}
