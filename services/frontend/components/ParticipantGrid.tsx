"use client";

import React from "react";
import VideoTile from "./VideoTile";
import CaptionOverlay from "./CaptionOverlay";
import { RemotePeerStream } from "@/lib/useVideoCall";
import { DashboardEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  selfStream: MediaStream | null;
  remoteStream: MediaStream | null;
  remoteStreams?: RemotePeerStream[];
  peerPresent: boolean;
  camOn: boolean;
  micOn: boolean;
  lowInternet?: boolean;
  captionsOn?: boolean;
  events?: DashboardEvent[];
  waitingMessage?: string;
  className?: string;
};

export default function ParticipantGrid({
  selfStream,
  remoteStream,
  remoteStreams = [],
  peerPresent,
  camOn,
  micOn,
  lowInternet = false,
  captionsOn = false,
  events = [],
  waitingMessage = "Waiting for participants to join...",
  className,
}: Props) {
  // Construct list of active tiles
  // 1. Self stream tile
  const tiles: { id: string; label: string; stream: MediaStream | null; isSelf: boolean; accent: "orange" | "neutral" }[] = [
    {
      id: "self",
      label: "You",
      stream: selfStream,
      isSelf: true,
      accent: "orange",
    },
  ];

  // 2. Add remote streams
  if (peerPresent) {
    if (remoteStreams.length > 0) {
      remoteStreams.forEach((rs, idx) => {
        tiles.push({
          id: rs.id || `remote-${idx}`,
          label: rs.label || `Participant ${idx + 2}`,
          stream: rs.stream,
          isSelf: false,
          accent: "neutral",
        });
      });
    } else {
      // Fallback single remote stream
      tiles.push({
        id: "remote-primary",
        label: "Remote Participant",
        stream: remoteStream,
        isSelf: false,
        accent: "neutral",
      });
    }
  }

  const total = tiles.length;

  // Grid layout class based on participant count
  let gridLayoutClass = "grid-cols-1 grid-rows-1";
  if (total === 2) {
    gridLayoutClass = "grid-cols-1 sm:grid-cols-2 grid-rows-2 sm:grid-rows-1";
  } else if (total === 3) {
    gridLayoutClass = "grid-cols-2 grid-rows-2";
  } else if (total >= 4) {
    gridLayoutClass = "grid-cols-2 grid-rows-2";
  }

  return (
    <div
      className={cn(
        "relative w-full h-full min-h-0 min-w-0 flex-1 flex flex-col items-center justify-center overflow-hidden bg-neutral-950 p-2 sm:p-3 rounded-2xl border border-white/10",
        className
      )}
    >
      {/* Participant Video Grid Container */}
      <div
        className={cn(
          "w-full h-full min-h-0 min-w-0 grid gap-2 sm:gap-3 items-stretch justify-stretch overflow-hidden",
          gridLayoutClass
        )}
      >
        {tiles.map((tile) => (
          <div key={tile.id} className="relative w-full h-full min-h-0 min-w-0 overflow-hidden rounded-xl bg-neutral-900 border border-white/5">
            <VideoTile
              stream={lowInternet && !tile.isSelf ? null : tile.stream}
              label={tile.label}
              muted={tile.isSelf}
              mirror={tile.isSelf}
              camOff={tile.isSelf ? !camOn : false}
              micOff={tile.isSelf ? !micOn : false}
              accent={tile.accent}
              placeholder={
                lowInternet
                  ? "Voice Call · Low Internet Mode"
                  : !peerPresent && !tile.isSelf
                  ? waitingMessage
                  : "Connecting video..."
              }
              className="h-full w-full"
            />
          </div>
        ))}
      </div>

      {/* Waiting overlay if alone in room */}
      {!peerPresent && (
        <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full bg-black/70 backdrop-blur-md border border-white/10 px-4 py-1.5 z-10 shadow-lg">
          <span className="h-1.5 w-1.5 rounded-full bg-orange-400 tv-pulse-dot" />
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-200">
            {waitingMessage}
          </span>
        </div>
      )}

      {/* Captions Overlay at bottom of video container */}
      <CaptionOverlay enabled={!!captionsOn} events={events} />
    </div>
  );
}
