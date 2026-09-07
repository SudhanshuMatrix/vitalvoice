"use client";

import React from "react";
import VideoTile from "./VideoTile";
import MeetingControls from "./MeetingControls";
import CaptionOverlay from "./CaptionOverlay";
import { RemotePeerStream } from "@/lib/useVideoCall";
import { DashboardEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  selfStream: MediaStream | null;
  peerStream: MediaStream | null;
  remoteStreams?: RemotePeerStream[];
  peerPresent: boolean;
  signalingConnected: boolean;
  peerConnected: boolean;
  micOn: boolean;
  camOn: boolean;
  camAvailable: boolean;
  lowInternet?: boolean;
  captionsOn?: boolean;
  selectedLanguage?: string;
  participantCount?: number;
  maxParticipants?: number;
  events?: DashboardEvent[];
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleLowInternet?: () => void;
  onToggleCaptions?: () => void;
  onSelectLanguage?: (code: string) => void;
  onInvite?: () => void;
};

export default function ClinicianVideoPanel({
  selfStream,
  peerStream,
  remoteStreams = [],
  peerPresent,
  signalingConnected,
  peerConnected,
  micOn,
  camOn,
  camAvailable,
  lowInternet = false,
  captionsOn = false,
  selectedLanguage = "hi",
  participantCount = 1,
  maxParticipants = 4,
  events = [],
  onToggleMic,
  onToggleCam,
  onToggleLowInternet,
  onToggleCaptions,
  onSelectLanguage,
  onInvite,
}: Props) {
  const statusLabel = lowInternet
    ? "Voice Mode"
    : !signalingConnected
    ? "Connecting…"
    : !peerPresent
    ? "Waiting for patient"
    : peerConnected
    ? "Connected"
    : "Handshake…";

  const statusTone = lowInternet
    ? "red"
    : !signalingConnected
    ? "amber"
    : peerConnected
    ? "emerald"
    : "amber";

  return (
    <div className="px-4 pt-3 pb-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <div className="text-[10px] font-bold tracking-[0.25em] uppercase text-neutral-500">
          Patient · {lowInternet ? "voice call" : "live video"}
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              statusTone === "emerald" && "bg-emerald-500 tv-pulse-dot",
              statusTone === "amber" && "bg-amber-500 tv-pulse-dot",
              statusTone === "red" && "bg-red-500 tv-pulse-dot"
            )}
          />
          <span className="text-[9px] font-mono uppercase tracking-[0.2em] text-neutral-500">
            {statusLabel} ({participantCount}/{maxParticipants})
          </span>
        </div>
      </div>

      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black border border-neutral-800">
        <VideoTile
          stream={peerPresent && !lowInternet ? peerStream : null}
          label="Patient"
          accent="orange"
          placeholder={
            lowInternet
              ? "Voice Call · Low Internet Mode"
              : peerPresent
              ? "Connecting video…"
              : "Share room code with patient"
          }
          className="h-full w-full"
        />

        {/* Self-view PIP */}
        {!lowInternet && (
          <div className="pointer-events-none absolute bottom-2 right-2 w-[32%] min-w-[64px] max-w-[110px] aspect-video z-10">
            <VideoTile
              stream={selfStream}
              label="You"
              muted
              mirror
              camOff={!camOn}
              micOff={!micOn}
              accent="neutral"
              compact
              className="h-full w-full ring-1 ring-black/30 shadow-lg"
            />
          </div>
        )}

        {/* Caption Overlay with selected language */}
        <CaptionOverlay enabled={!!captionsOn} events={events} targetLanguage={selectedLanguage} />
      </div>

      <div className="flex justify-center pt-0.5">
        <MeetingControls
          micOn={micOn}
          camOn={camOn}
          camAvailable={camAvailable}
          lowInternet={lowInternet}
          captionsOn={captionsOn}
          selectedLanguage={selectedLanguage}
          participantCount={participantCount}
          maxParticipants={maxParticipants}
          onToggleMic={onToggleMic}
          onToggleCam={onToggleCam}
          onToggleLowInternet={onToggleLowInternet}
          onToggleCaptions={onToggleCaptions}
          onSelectLanguage={onSelectLanguage}
          onInvite={onInvite}
          showLeave={false}
          compact
          className="bg-neutral-900/90 border-neutral-800"
        />
      </div>
    </div>
  );
}
