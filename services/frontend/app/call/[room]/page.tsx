"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { startAudioCapture, AudioCaptureHandle } from "@/lib/audioCapture";
import { BACKEND_WS } from "@/lib/types";
import { normalizeRoomId, ROOM_CODE_LEN, cn } from "@/lib/utils";
import { requestCallMedia, describeMediaError } from "@/lib/userMedia";
import { useVideoCall } from "@/lib/useVideoCall";
import MeetingControls from "@/components/MeetingControls";
import ParticipantGrid from "@/components/ParticipantGrid";
import InviteModal from "@/components/InviteModal";
import { useDashboardEvents } from "@/lib/dashboardSocket";

import ConsultationAnalysisModal from "@/components/ConsultationAnalysisModal";

type Status = "idle" | "starting" | "live" | "full" | "ended";

export default function DirectCallJoinPage() {
  const params = useParams();
  const router = useRouter();
  const roomId = normalizeRoomId(params.room);

  const [status, setStatus] = useState<Status>("idle");
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [hasCamera, setHasCamera] = useState(false);
  const [lowInternet, setLowInternet] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("hi");
  const [inviteOpen, setInviteOpen] = useState(false);

  const captureRef = useRef<AudioCaptureHandle | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const events = useDashboardEvents(status === "live" ? roomId : null);

  const roleKey = useRef(`guest-${Math.random().toString(36).substring(2, 7)}`);

  const call = useVideoCall({
    roomId: status === "live" ? roomId : null,
    role: roleKey.current,
    localStream: stream,
    enabled: status === "live",
    voiceOnly: lowInternet,
  });

  const validRoom = !!roomId && roomId.length === ROOM_CODE_LEN;

  // React to server full state
  useEffect(() => {
    if (call.isFull) {
      setStatus("full");
      setError("This call is full. The maximum number of participants is 4.");
    }
  }, [call.isFull]);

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
          `Could not verify room (${check.status}). Check backend connection.`
        );
      }
      const meta = (await check.json()) as { exists: boolean; is_full?: boolean; active_participants?: number };
      if (!meta.exists) {
        throw new Error(
          "Room not found. Please verify the link room code with the host."
        );
      }

      if (meta.is_full) {
        setStatus("full");
        setError("This call is full. The maximum number of participants is 4.");
        return;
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
    setShowAnalysis(true);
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
      const s = streamRef.current;
      if (s) {
        s.getVideoTracks().forEach((t) => t.stop());
      }
      setCamOn(false);
    } else {
      try {
        const media = await requestCallMedia({ video: true });
        const oldStream = streamRef.current;
        if (oldStream) {
          oldStream.getTracks().forEach((t) => t.stop());
        }
        streamRef.current = media.stream;
        setStream(media.stream);
        setHasCamera(media.hasVideo);
        setCamOn(media.hasVideo);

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
        title="Invalid Call Room Code"
        body={`Please check the link provided by the caller. Room code must be a 4-digit ID.`}
      />
    );
  }

  if (status === "full") {
    return (
      <ErrorShell
        title="This call is full."
        body="The maximum number of participants is 4. Someone must leave before you can join."
      >
        <Link
          href="/"
          className="mt-6 inline-flex items-center rounded-[10px] bg-orange-500 px-6 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-black hover:bg-orange-400"
        >
          Return Home
        </Link>
      </ErrorShell>
    );
  }

  if (status === "ended") {
    return (
      <>
        <ConsultationAnalysisModal
          isOpen={showAnalysis}
          roomId={roomId}
          onClose={() => router.push("/")}
        />
        {!showAnalysis && (
          <ErrorShell title="Call Left" body="You have left the video consultation.">
            <Link
              href="/"
              className="mt-6 inline-flex items-center rounded-[10px] bg-orange-500 px-6 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-black hover:bg-orange-400"
            >
              Return Home
            </Link>
          </ErrorShell>
        )}
      </>
    );
  }

  if (status !== "live") {
    return (
      <PreJoinScreen
        roomId={roomId}
        displayName={displayName}
        setDisplayName={setDisplayName}
        onJoin={start}
        starting={status === "starting"}
        error={error}
        lowInternet={lowInternet}
        setLowInternet={setLowInternet}
      />
    );
  }

  return (
    <div className="h-[100dvh] w-screen bg-black text-white flex flex-col relative overflow-hidden select-none">
      {/* Header */}
      <header className="relative z-30 flex items-center justify-between px-4 sm:px-8 py-2.5 bg-black/80 backdrop-blur-md border-b border-white/10 shrink-0">
        <Link href="/" className="flex items-center gap-2 font-['Space_Grotesk'] text-[15px] font-bold tracking-tight">
          <span className="relative inline-block h-2 w-2 rounded-full bg-orange-500">
            <span className="absolute inset-0 rounded-full bg-orange-500 tv-pulse-dot" />
          </span>
          <span className="text-orange-500">VITAL</span>
          <span className="text-white -ml-2">VOICE</span>
        </Link>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-mono text-neutral-300">
            <span className={cn("h-1.5 w-1.5 rounded-full", call.signalingConnected ? "bg-emerald-400 tv-pulse-dot" : "bg-amber-400")} />
            <span>room <span className="text-orange-400 tracking-widest">{roomId}</span></span>
          </div>
          <span className="text-xs font-mono text-neutral-400 hidden sm:inline">
            {call.participantCount}/4 participants
          </span>
        </div>
      </header>

      {/* Main Video Call Area (Strictly zero scrolling) */}
      <main className="relative flex-1 min-h-0 min-w-0 w-full p-2 sm:p-4 flex flex-col items-center justify-center overflow-hidden">
        <ParticipantGrid
          selfStream={stream}
          remoteStream={call.remoteStream}
          remoteStreams={call.remoteStreams}
          peerPresent={call.peerPresent}
          camOn={camOn}
          micOn={micOn}
          lowInternet={lowInternet}
          captionsOn={captionsOn}
          targetLanguage={selectedLanguage}
          events={events}
          waitingMessage={`Waiting for clinician & participants (Room ${roomId})...`}
          className="w-full h-full max-w-7xl mx-auto"
        />
      </main>

      {/* Control Bar */}
      <footer className="relative z-30 pb-4 pt-2 flex justify-center shrink-0">
        <MeetingControls
          micOn={micOn}
          camOn={camOn}
          camAvailable={hasCamera}
          lowInternet={lowInternet}
          captionsOn={captionsOn}
          selectedLanguage={selectedLanguage}
          onSelectLanguage={setSelectedLanguage}
          participantCount={call.participantCount}
          maxParticipants={4}
          onToggleMic={toggleMic}
          onToggleCam={toggleCam}
          onToggleLowInternet={toggleLowInternet}
          onToggleCaptions={() => setCaptionsOn((v) => !v)}
          onInvite={() => setInviteOpen(true)}
          onLeave={leave}
          leaveLabel="Leave call"
        />
      </footer>

      {/* Invite Modal */}
      <InviteModal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        roomId={roomId}
        participantCount={call.participantCount}
        maxParticipants={4}
      />
    </div>
  );
}

function PreJoinScreen({
  roomId,
  displayName,
  setDisplayName,
  onJoin,
  starting,
  error,
  lowInternet,
  setLowInternet,
}: {
  roomId: string;
  displayName: string;
  setDisplayName: (v: string) => void;
  onJoin: () => void;
  starting: boolean;
  error: string | null;
  lowInternet: boolean;
  setLowInternet: (v: boolean) => void;
}) {
  return (
    <div className="min-h-screen bg-neutral-950 text-white flex flex-col items-center justify-center px-6 py-12 relative overflow-hidden">
      <Link
        href="/"
        className="absolute top-6 left-6 text-[11px] font-bold uppercase tracking-[0.2em] text-neutral-500 hover:text-orange-400 transition-colors"
      >
        ← Home
      </Link>

      <div className="w-full max-w-md text-center space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-orange-500 tv-pulse-dot" />
          <span className="text-[10px] font-bold tracking-[0.25em] uppercase text-neutral-300">
            VITALVOICE Video Consultation
          </span>
        </div>

        <div>
          <h1 className="font-['Space_Grotesk'] text-3xl sm:text-4xl font-bold tracking-tight">
            Join Consultation
          </h1>
          <p className="mt-2 font-mono text-sm text-neutral-400">
            room <span className="text-orange-400 tracking-[0.25em] ml-1">{roomId}</span>
          </p>
        </div>

        {/* Display Name Input */}
        <div className="text-left space-y-1.5">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
            Your Display Name (Optional)
          </label>
          <input
            type="text"
            placeholder="e.g. John Doe"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full rounded-xl bg-neutral-900 border border-white/10 px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500 transition-colors"
          />
        </div>

        {/* Call Mode Selector */}
        <div className="bg-neutral-900/60 border border-white/10 rounded-xl p-4 text-left space-y-3">
          <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
            Select Call Option
          </label>
          <div className="space-y-2">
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
                <span className="text-[10px] text-neutral-500 font-normal">Disables video to save bandwidth for rural networks.</span>
              </span>
            </label>
          </div>
        </div>

        <button
          type="button"
          onClick={onJoin}
          disabled={starting}
          className={cn(
            "w-full rounded-xl bg-orange-500 py-3.5 text-[12px] font-bold uppercase tracking-[0.22em] text-black transition-colors shadow-lg",
            starting ? "opacity-60 cursor-not-allowed" : "hover:bg-orange-400"
          )}
        >
          {starting ? "Connecting to call..." : "Join Call Now"}
        </button>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-left">
            <p className="text-[10px] font-bold tracking-[0.22em] uppercase text-red-400 mb-1">
              · Cannot Join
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
      <p className="font-mono text-orange-500 text-lg font-bold">{title}</p>
      <p className="text-sm text-neutral-400 max-w-md leading-relaxed">{body}</p>
      {children ?? (
        <Link href="/" className="mt-4 text-sm underline text-neutral-400 hover:text-white">
          Return to home
        </Link>
      )}
    </div>
  );
}
