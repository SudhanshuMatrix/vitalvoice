"use client";

import { useEffect, useRef, useState } from "react";
import { BACKEND_WS, Role } from "./types";
import { showErrorPopup } from "./errorPopup";

export type RemotePeerStream = {
  id: string;
  label: string;
  stream: MediaStream;
};

export type VideoCallState = {
  remoteStream: MediaStream | null; // Primary remote stream for backward compatibility
  remoteStreams: RemotePeerStream[]; // List of all remote Streams (for up to 3 remote participants)
  participantCount: number; // Total active participants including self
  peerConnected: boolean;
  signalingConnected: boolean;
  peerPresent: boolean;
  error: string | null;
  isFull: boolean;
};

const INITIAL: VideoCallState = {
  remoteStream: null,
  remoteStreams: [],
  participantCount: 1,
  peerConnected: false,
  signalingConnected: false,
  peerPresent: false,
  error: null,
  isFull: false,
};

const METERED_USER = "549f459ae4a48f00b18c813d";
const METERED_CRED = "FzJf5f9bRbxp0GLm";

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.relay.metered.ca:80" },
  { urls: "stun:stun.l.google.com:19302" },
  {
    urls: "turn:global.relay.metered.ca:80",
    username: METERED_USER,
    credential: METERED_CRED,
  },
  {
    urls: "turn:global.relay.metered.ca:80?transport=tcp",
    username: METERED_USER,
    credential: METERED_CRED,
  },
  {
    urls: "turn:global.relay.metered.ca:443",
    username: METERED_USER,
    credential: METERED_CRED,
  },
  {
    urls: "turns:global.relay.metered.ca:443?transport=tcp",
    username: METERED_USER,
    credential: METERED_CRED,
  },
];

type Opts = {
  roomId: string | null;
  role: Role | string;
  localStream: MediaStream | null;
  enabled: boolean;
  voiceOnly?: boolean;
};

/**
 * Multi-participant WebRTC call manager in a room (up to 4 participants max).
 * Supports 1:1 legacy calling as well as 4-participant mesh video/audio.
 */
export function useVideoCall({ roomId, role, localStream, enabled, voiceOnly = false }: Opts): VideoCallState {
  const [state, setState] = useState<VideoCallState>(INITIAL);

  // Map of peerKey -> RTCPeerConnection
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  // Primary fallback peer connection for 1:1 legacy mode
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamsMapRef = useRef<Map<string, MediaStream>>(new Map());
  
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);
  const remoteDescSet = useRef(false);
  const peerPresentRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(localStream);
  const destroyedRef = useRef(false);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    localStreamRef.current = localStream;
  }, [localStream]);

  const polite = role === "patient";

  useEffect(() => {
    if (!enabled || !roomId) return;

    destroyedRef.current = false;

    const tag = `[call:${role}]`;

    const updateRemoteStreamsState = () => {
      const list: RemotePeerStream[] = [];
      remoteStreamsMapRef.current.forEach((stream, id) => {
        let label = "Participant";
        if (id.includes("clinician") || id.includes("doctor")) label = "Doctor";
        else if (id.includes("patient")) label = "Patient";
        else if (id.includes("guest")) label = `Guest (${id.slice(-4)})`;
        list.push({ id, label, stream });
      });
      
      const primaryStream = list[0]?.stream || remoteStreamRef.current;
      setState((s) => ({
        ...s,
        remoteStream: primaryStream,
        remoteStreams: list,
      }));
    };

    const sendSignal = (msg: any) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        console.log(tag, "ws send", msg.type);
        ws.send(JSON.stringify(msg));
      }
    };

    const addLocalTracks = (pc: RTCPeerConnection) => {
      const ls = localStreamRef.current;
      if (!ls) return;
      const senders = pc.getSenders();
      for (const track of ls.getTracks()) {
        if (voiceOnly && track.kind === "video") continue;
        const existing = senders.find((s) => s.track?.kind === track.kind);
        if (existing) {
          existing.replaceTrack(track).catch(() => {});
        } else {
          try {
            pc.addTrack(track, ls);
          } catch {}
        }
      }
    };

    const createAndSendOffer = async (targetPeer?: string) => {
      const pc = pcRef.current;
      if (!pc) return;
      if (pc.signalingState !== "stable" && pc.signalingState !== "have-local-offer") return;
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (pc.localDescription) {
          sendSignal({ type: "offer", sdp: pc.localDescription.toJSON(), target: targetPeer });
        }
      } catch (e) {
        console.error(tag, "offer failed", e);
      }
    };

    const buildPeerConnection = (peerId?: string) => {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcRef.current = pc;
      if (peerId) pcsRef.current.set(peerId, pc);

      remoteDescSet.current = false;
      pendingCandidates.current = [];

      const remote = new MediaStream();
      remoteStreamRef.current = remote;
      if (peerId) remoteStreamsMapRef.current.set(peerId, remote);

      pc.ontrack = (e) => {
        const stream = (peerId && remoteStreamsMapRef.current.get(peerId)) || remoteStreamRef.current;
        if (!stream) return;
        const incoming = e.streams[0];
        if (incoming) {
          incoming.getTracks().forEach((t) => {
            if (!stream.getTracks().find((rt) => rt.id === t.id)) {
              stream.addTrack(t);
            }
          });
        } else if (!stream.getTracks().find((t) => t.id === e.track.id)) {
          stream.addTrack(e.track);
        }
        updateRemoteStreamsState();
      };

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendSignal({ type: "ice", candidate: e.candidate.toJSON(), target: peerId });
        }
      };

      pc.onconnectionstatechange = () => {
        const cs = pc.connectionState;
        setState((s) => ({ ...s, peerConnected: cs === "connected" }));
        if (cs === "failed" && !polite && peerPresentRef.current) {
          pc.restartIce();
          createAndSendOffer(peerId);
        }
      };

      if (voiceOnly) {
        try {
          pc.addTransceiver("video", { direction: "inactive" });
        } catch {}
      }

      addLocalTracks(pc);
      return pc;
    };

    const resetPeerConnection = () => {
      const pc = pcRef.current;
      if (pc) {
        try { pc.close(); } catch {}
      }
      pcsRef.current.forEach((p) => { try { p.close(); } catch {} });
      pcsRef.current.clear();
      remoteStreamsMapRef.current.clear();
      pcRef.current = null;
      remoteStreamRef.current = null;
      setState((s) => ({ ...s, remoteStream: null, remoteStreams: [], peerConnected: false }));
      buildPeerConnection();
    };

    const openSignaling = () => {
      if (destroyedRef.current) return;
      let hasOpened = false;
      const url = `${BACKEND_WS}/ws/signal/${encodeURIComponent(role)}/${encodeURIComponent(roomId)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        hasOpened = true;
        console.log(tag, "signaling WS open");
        setState((s) => ({ ...s, signalingConnected: true, error: null, isFull: false }));
      };

      ws.onclose = (ev) => {
        console.warn(tag, "signaling WS close", ev.code, ev.reason);
        
        // Handle server-side 4-participant limit rejection
        if (ev.code === 4403 || ev.reason?.includes("full")) {
          const fullMsg = "This call is full. The maximum number of participants is 4.";
          setState((s) => ({
            ...s,
            signalingConnected: false,
            peerPresent: false,
            isFull: true,
            error: fullMsg,
          }));
          return;
        }

        setState((s) => ({ ...s, signalingConnected: false, peerPresent: false }));
        peerPresentRef.current = false;
        
        if (ev.code === 4000) {
          setState((s) => ({ ...s, error: "Another tab joined as this role. Close one." }));
          return;
        }

        if (!destroyedRef.current) {
          reconnectTimer.current = setTimeout(openSignaling, 2000);
        }
      };

      ws.onerror = (err) => {
        console.error(tag, "signaling WS error", err);
        if (!hasOpened) {
          const mode = (process.env.MODE || process.env.ENV || "").toLowerCase();
          if (mode === "dev") {
            console.error("[VideoCall WS ERROR in Dev Mode]");
          } else {
            showErrorPopup("Signaling server handshake failed with HTTP 500.");
          }
        }
      };

      ws.onmessage = async (ev) => {
        let msg: any;
        try {
          msg = JSON.parse(typeof ev.data === "string" ? ev.data : "");
        } catch {
          return;
        }

        if (msg && msg.error) {
          if (msg.status === 403 || msg.error.includes("full")) {
            setState((s) => ({
              ...s,
              isFull: true,
              error: "This call is full. The maximum number of participants is 4.",
            }));
          }
          return;
        }

        const pc = pcRef.current;
        if (!pc) return;

        switch (msg.type) {
          case "ready": {
            const count = msg.count || (msg.peer ? 2 : 1);
            peerPresentRef.current = !!msg.peer;
            setState((s) => ({
              ...s,
              peerPresent: !!msg.peer,
              participantCount: count,
            }));
            break;
          }

          case "peer-joined": {
            const count = msg.count || 2;
            peerPresentRef.current = true;
            setState((s) => ({
              ...s,
              peerPresent: true,
              participantCount: count,
            }));
            if (!polite && localStreamRef.current) {
              await createAndSendOffer(msg.peer);
            }
            break;
          }

          case "peer-left": {
            const count = msg.count || 1;
            peerPresentRef.current = count > 1;
            if (msg.peer) {
              remoteStreamsMapRef.current.delete(msg.peer);
              updateRemoteStreamsState();
            }
            setState((s) => ({
              ...s,
              peerPresent: count > 1,
              peerConnected: count > 1,
              participantCount: count,
            }));
            if (count <= 1) {
              resetPeerConnection();
            }
            break;
          }

          case "offer": {
            try {
              await pc.setRemoteDescription(msg.sdp);
              remoteDescSet.current = true;
              for (const c of pendingCandidates.current) {
                try { await pc.addIceCandidate(c); } catch {}
              }
              pendingCandidates.current = [];
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (pc.localDescription) {
                sendSignal({ type: "answer", sdp: pc.localDescription.toJSON(), target: msg.from });
              }
            } catch (e) {
              console.error(tag, "offer handle failed", e);
            }
            break;
          }

          case "answer": {
            try {
              if (pc.signalingState === "have-local-offer") {
                await pc.setRemoteDescription(msg.sdp);
                remoteDescSet.current = true;
                for (const c of pendingCandidates.current) {
                  try { await pc.addIceCandidate(c); } catch {}
                }
                pendingCandidates.current = [];
              }
            } catch (e) {
              console.error(tag, "answer handle failed", e);
            }
            break;
          }

          case "ice": {
            if (remoteDescSet.current) {
              try { await pc.addIceCandidate(msg.candidate); } catch {}
            } else {
              pendingCandidates.current.push(msg.candidate);
            }
            break;
          }
        }
      };
    };

    buildPeerConnection();
    openSignaling();

    return () => {
      destroyedRef.current = true;
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
      try { wsRef.current?.close(); } catch {}
      try { pcRef.current?.close(); } catch {}
      pcsRef.current.forEach((p) => { try { p.close(); } catch {} });
      wsRef.current = null;
      pcRef.current = null;
      remoteStreamRef.current = null;
      remoteStreamsMapRef.current.clear();
      peerPresentRef.current = false;
      setState(INITIAL);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, roomId, role, voiceOnly]);

  // Sync local tracks into peer connections whenever stream changes
  useEffect(() => {
    const pc = pcRef.current;
    if (!pc || !localStream) return;

    const senders = pc.getSenders();
    let tracksChanged = false;
    for (const track of localStream.getTracks()) {
      const existing = senders.find((s) => s.track?.kind === track.kind);
      if (existing) {
        if (existing.track !== track) {
          existing.replaceTrack(track).catch(() => {});
        }
      } else {
        try {
          pc.addTrack(track, localStream);
          tracksChanged = true;
        } catch {}
      }
    }

    if (tracksChanged && role === "clinician" && peerPresentRef.current) {
      (async () => {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (pc.localDescription && wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({
              type: "offer",
              sdp: pc.localDescription.toJSON(),
            }));
          }
        } catch {}
      })();
    }
  }, [localStream, role]);

  return state;
}
