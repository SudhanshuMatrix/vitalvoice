"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { startAudioCapture, AudioCaptureHandle } from "@/lib/audioCapture";
import { BACKEND_WS } from "@/lib/types";
import { normalizeRoomId, ROOM_CODE_LEN, cn } from "@/lib/utils";
import { requestCallMedia, describeMediaError } from "@/lib/userMedia";
import { useVideoCall } from "@/lib/useVideoCall";
import VideoTile from "@/components/VideoTile";
import MeetingControls from "@/components/MeetingControls";

type Status = "idle" | "starting" | "live" | "ended";

export default function OnlinePatientPage() {
  const params = useParams();
  const roomId = normalizeRoomId(params.room);

  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [hasCamera, setHasCamera] = useState(false);
  const [lowInternet, setLowInternet] = useState(false);

  const captureRef = useRef<AudioCaptureHandle | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const call = useVideoCall({
    roomId: status === "live" ? roomId : null,
    role: "patient",
    localStream: stream,
    enabled: status === "live",
    voiceOnly: lowInternet,
  });

  const validRoom = !!roomId && roomId.length === ROOM_CODE_LEN;

  const stopEverything = useCallback(() => {
    try { captureRef.current?.stop(); } catch {}
    captureRef.current = null;
    const s = streamRef.current;
    if (s) {
      s.getTracks().forEach((t) => t.stop());
    }
    streamRef.current = null;
    setStream(null);
  }, []);

  useEffect(() => () => stopEverything(), [stopEverything]);

  const start = async () => {
    setError(null);
    setStatus("starting");
    try {
      const check = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`);
      if (!check.ok) {
        throw new Error(
          `Could not verify room (${check.status}). Check that the backend is reachable.`
        );
      }
      const meta = (await check.json()) as { exists: boolean };
      if (!meta.exists) {
        throw new Error(
          "Room not found. Use the exact 4-digit code from the clinician, or start a new session."
        );
      }

      const media = await requestCallMedia({ video: !lowInternet });
      streamRef.current = media.stream;
      setStream(media.stream);
      setHasCamera(media.hasVideo);
      setCamOn(media.hasVideo && !lowInternet);
      setMicOn(true);

      captureRef.current = await startAudioCapture({
        stream: media.stream,
        role: "patient",
        wsUrl: `${BACKEND_WS}/ws/audio/patient/${encodeURIComponent(roomId)}`,
      });

      setStatus("live");
    } catch (e) {
      console.error(e);
      setError(describeMediaError(e));
      setStatus("idle");
    }
  };

  const leave = () => {
    stopEverything();
    setStatus("ended");
  };

  const toggleMic = () => {
    const s = streamRef.current;
    if (!s) return;
    const next = !micOn;
    s.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
  };

  const toggleCam = () => {
    const s = streamRef.current;
    if (!s || !hasCamera || lowInternet) return;
    const next = !camOn;
    s.getVideoTracks().forEach((t) => (t.enabled = next));
    setCamOn(next);
  };

  const toggleLowInternet = async () => {
    const next = !lowInternet;
    setLowInternet(next);

    if (next) {
      // Enable Low Internet: stop camera track to save local upload bandwidth
      const s = streamRef.current;
      if (s) {
        s.getVideoTracks().forEach((t) => t.stop());
      }
      setCamOn(false);
    } else {
      // Disable Low Internet: request video media again
      try {
        const media = await requestCallMedia({ video: true });

        // Stop old stream
        const oldStream = streamRef.current;
        if (oldStream) {
          oldStream.getTracks().forEach((t) => t.stop());
        }

        streamRef.current = media.stream;
        setStream(media.stream);
        setHasCamera(media.hasVideo);
        setCamOn(media.hasVideo);

        // Restart audio capture with the new stream
        if (captureRef.current) {
          try { captureRef.current.stop(); } catch {}
          captureRef.current = await startAudioCapture({
            stream: media.stream,
            role: "patient",
            wsUrl: `${BACKEND_WS}/ws/audio/patient/${encodeURIComponent(roomId)}`,
          });
        }
      } catch (e) {
        console.error("Failed to restore video stream", e);
        setLowInternet(true);
      }
    }
  };

  if (!validRoom) {
    return (
      <ErrorShell
        title="Invalid room code"
        body={`Use a ${ROOM_CODE_LEN}-digit code from the telehealth lobby.`}
      />
    );
  }

  if (status === "ended") {
    return (
      <ErrorShell title="Session ended" body="You’ve left the call.">
        <Link
          href="/online"
          className="mt-6 inline-flex items-center rounded-[10px] bg-orange-500 px-6 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-black hover:bg-orange-400"
        >
          Back to telehealth
        </Link>
      </ErrorShell>
    );
  }

  if (status !== "live") {
    return (
      <PreJoinScreen
        roomId={roomId}
        onJoin={start}
        starting={status === "starting"}
        error={error}
        lowInternet={lowInternet}
        setLowInternet={setLowInternet}
      />
    );
  }

  const waitingForClinician = !call.peerPresent;
  const peerStream = call.remoteStream;

  return (
    <div className="min-h-screen bg-black text-white flex flex-col relative overflow-hidden">
      {/* Top bar */}
      <header className="relative z-30 flex items-center justify-between px-5 md:px-8 py-3 bg-black/70 backdrop-blur-md border-b border-white/5">
        <Link
          href="/"
          className="flex items-center gap-2 font-['Space_Grotesk'] text-[15px] font-bold tracking-tight"
        >
          <span className="relative inline-block h-2 w-2 rounded-full bg-orange-500">
            <span className="absolute inset-0 rounded-full bg-orange-500 tv-pulse-dot" />
          </span>
          <span className="text-orange-500">TRUE</span>
          <span className="text-white -ml-2">VOICE</span>
        </Link>
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                call.signalingConnected ? "bg-emerald-400 tv-pulse-dot" : "bg-amber-400"
              )}
            />
            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-neutral-300">
              {call.signalingConnected ? "connected" : "connecting…"}
            </span>
          </div>
          <div className="rounded-md bg-white/5 border border-white/10 px-2.5 py-1 text-[10px] font-mono text-neutral-300">
            room <span className="text-orange-400 tracking-widest">{roomId}</span>
          </div>
        </div>
      </header>

      {/* Stage */}
      <main className="relative flex-1 flex items-stretch justify-center p-4 md:p-6">
        <div className="relative flex-1 max-w-7xl mx-auto">
          <VideoTile
            stream={peerStream}
            label="Clinician"
            placeholder={
              lowInternet
                ? "Voice Call · Low Internet Mode active"
                : waitingForClinician
                ? "Waiting for the clinician to join…"
                : "Connecting video…"
            }
            accent="neutral"
            className="h-full w-full aspect-video"
          />

          {/* Self-view PIP */}
          {!lowInternet && (
            <div className="pointer-events-none absolute bottom-4 right-4 w-[22%] max-w-[240px] min-w-[140px] aspect-video">
              <VideoTile
                stream={stream}
                label="You"
                muted
                mirror
                camOff={!camOn}
                micOff={!micOn}
                accent="orange"
                compact
                className="h-full w-full"
              />
            </div>
          )}

          {/* Low Internet status overlay */}
          {lowInternet && (
            <div className="pointer-events-none absolute bottom-4 right-4 flex items-center gap-2 rounded-lg bg-red-950/80 border border-red-500/30 px-3.5 py-2">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" className="text-red-400">
                <path d="M12 20h.01M8 16a5 5 0 018 0M5 12a9 9 0 0114 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
              </svg>
              <span className="text-[10px] font-bold uppercase tracking-wider text-red-300">
                Low Internet Mode
              </span>
            </div>
          )}

          {/* Waiting overlay */}
          {waitingForClinician && (
            <div className="pointer-events-none absolute top-6 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full bg-black/60 backdrop-blur-md border border-white/10 px-4 py-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-400 tv-pulse-dot" />
              <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-neutral-200">
                Waiting for clinician · share room {roomId}
              </span>
            </div>
          )}
        </div>
      </main>

      {/* Control bar */}
      <footer className="relative z-30 pb-5 pt-2 flex justify-center">
        <MeetingControls
          micOn={micOn}
          camOn={camOn}
          camAvailable={hasCamera}
          lowInternet={lowInternet}
          onToggleMic={toggleMic}
          onToggleCam={toggleCam}
          onToggleLowInternet={toggleLowInternet}
          onLeave={leave}
          leaveLabel="Leave call"
        />
      </footer>
    </div>
  );
}

function PreJoinScreen({
  roomId,
  onJoin,
  starting,
  error,
  lowInternet,
  setLowInternet,
}: {
  roomId: string;
  onJoin: () => void;
  starting: boolean;
  error: string | null;
  lowInternet: boolean;
  setLowInternet: (v: boolean) => void;
}) {
  return (
    <div className="min-h-screen bg-neutral-950 text-white flex flex-col items-center justify-center px-6 py-16 relative overflow-hidden">
      <Link
        href="/online"
        className="absolute top-6 left-6 text-[11px] font-bold uppercase tracking-[0.2em] text-neutral-500 hover:text-orange-400 transition-colors"
      >
        ← Telehealth
      </Link>

      <div className="w-full max-w-md text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-orange-500 tv-pulse-dot" />
          <span className="text-[10px] font-bold tracking-[0.25em] uppercase text-neutral-300">
            Patient · ready to join
          </span>
        </div>

        <h1 className="mt-8 font-['Space_Grotesk'] text-4xl md:text-5xl font-bold tracking-tight">
          Join the consultation
        </h1>

        <p className="mt-4 font-mono text-base text-neutral-400">
          room <span className="text-orange-400 tracking-[0.3em] ml-1">{roomId}</span>
        </p>

        {/* Call Mode Selector */}
        <div className="mt-8 bg-neutral-900/60 border border-white/10 rounded-xl p-5 text-left max-w-sm mx-auto space-y-4">
          <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
            Select Call Option
          </label>
          <div className="space-y-3">
            <label className="flex items-start gap-3 cursor-pointer text-sm font-medium text-white hover:text-orange-400 transition-colors select-none">
              <input
                type="radio"
                name="callMode"
                checked={!lowInternet}
                onChange={() => setLowInternet(false)}
                className="accent-orange-500 h-4 w-4 mt-0.5 shrink-0"
              />
              <span className="flex flex-col">
                <span>Video Call (Standard)</span>
                <span className="text-[10px] text-neutral-500 font-normal">Standard quality video & audio consultation.</span>
              </span>
            </label>
            <label className="flex items-start gap-3 cursor-pointer text-sm font-medium text-white hover:text-orange-400 transition-colors select-none">
              <input
                type="radio"
                name="callMode"
                checked={lowInternet}
                onChange={() => setLowInternet(true)}
                className="accent-orange-500 h-4 w-4 mt-0.5 shrink-0"
              />
              <span className="flex flex-col">
                <span>Voice Call (Low Internet Mode)</span>
                <span className="text-[10px] text-neutral-500 font-normal">Disables video to save up to 95% bandwidth. Recommended for rural or slow networks.</span>
              </span>
            </label>
          </div>
        </div>

        <p className="mt-6 text-xs text-neutral-500 leading-relaxed max-w-sm mx-auto">
          We’ll ask for microphone {!lowInternet && "and camera"} access. You can mute or change modes anytime during the call.
        </p>

        <button
          type="button"
          onClick={onJoin}
          disabled={starting}
          className={cn(
            "mt-8 rounded-[10px] bg-orange-500 px-8 py-4 text-[12px] font-bold uppercase tracking-[0.22em] text-black transition-colors",
            starting ? "opacity-60 cursor-not-allowed" : "hover:bg-orange-400"
          )}
        >
          {starting ? "Connecting…" : "Join call"}
        </button>

        {error && (
          <div className="mt-8 max-w-sm mx-auto rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-left">
            <p className="text-[10px] font-bold tracking-[0.22em] uppercase text-red-400 mb-1">
              · Could not start
            </p>
            <p className="text-xs font-mono text-red-300 whitespace-pre-wrap break-words">
              {error}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function ErrorShell({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center gap-2 px-6 text-center">
      <p className="font-mono text-orange-500">{title}</p>
      <p className="text-sm text-neutral-400 max-w-md">{body}</p>
      {children ?? (
        <Link
          href="/online"
          className="mt-4 text-sm underline text-neutral-400 hover:text-white"
        >
          Back to telehealth
        </Link>
      )}
    </div>
  );
}
