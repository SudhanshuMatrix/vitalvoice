"""WebRTC signaling relay with multi-peer mesh support and participant limit.

Relays JSON signaling messages between peers in a room (up to 4 active participants max).
The server never touches SDP or ICE candidates; it forwards them to target peers.

Message envelope (JSON text frames):
    { "type": "offer" | "answer" | "ice", "target"?: string, ...payload }

Server-originated notifications:
    { "type": "ready", "peer": str|null, "peers": list[str], "count": int, "max": 4 }
    { "type": "peer-joined", "peer": str, "count": int }
    { "type": "peer-left", "peer": str, "count": int }
    { "type": "count-update", "count": int, "max": 4 }
"""

import asyncio
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.rooms import rooms as rooms_mgr

logger = logging.getLogger("vitalvoice.signal")

MAX_PARTICIPANTS = 4

router = APIRouter()


async def _safe_send_json(ws: WebSocket, payload: dict) -> bool:
    try:
        await ws.send_json(payload)
        return True
    except Exception:
        return False


@router.websocket("/ws/signal/{role}/{room_id}")
async def signal_relay(ws: WebSocket, role: str, room_id: str) -> None:
    await ws.accept()

    room = rooms_mgr.get(room_id)
    if room is None:
        await ws.close(code=4404, reason=f"unknown room: {room_id}")
        return

    # Check if this connection is a replacement for an existing socket
    stale = room.peers.get(role)
    is_replacement = stale is not None and stale is not ws

    # Enforce maximum 4 participants server-side
    if not is_replacement and room.is_full(MAX_PARTICIPANTS):
        logger.warning("[signal] Room %s full (%d/%d). Rejecting %s", room_id, room.active_peer_count(), MAX_PARTICIPANTS, role)
        await _safe_send_json(ws, {
            "type": "error",
            "error": "This call is full. The maximum number of participants is 4.",
            "status": 403,
        })
        await ws.close(code=4403, reason="This call is full. The maximum number of participants is 4.")
        return

    # If another socket is already registered under this role key, close it cleanly
    if stale is not None and stale is not ws:
        try:
            await stale.close(code=4000, reason="replaced by new peer")
        except Exception:
            pass

    room.peers[role] = ws
    active_count = room.active_peer_count()
    other_peers = [p for p in room.peers.keys() if p != role]
    first_other = other_peers[0] if other_peers else None

    logger.info(
        "[signal] %s@%s connected (active=%d/%d, others=%s)",
        role, room_id, active_count, MAX_PARTICIPANTS, other_peers,
    )

    # 1. Send state to the newly connected peer
    await _safe_send_json(ws, {
        "type": "ready",
        "peer": first_other,
        "peers": list(room.peers.keys()),
        "count": active_count,
        "max": MAX_PARTICIPANTS,
    })

    # 2. Notify all existing peers about the new participant
    dead_peers = []
    for peer_key, peer_ws in list(room.peers.items()):
        if peer_key == role:
            continue
        sent = await _safe_send_json(peer_ws, {
            "type": "peer-joined",
            "peer": role,
            "count": active_count,
            "max": MAX_PARTICIPANTS,
        })
        if not sent:
            dead_peers.append(peer_key)

    # Clean up dead sockets
    for d in dead_peers:
        room.peers.pop(d, None)

    try:
        while True:
            msg = await ws.receive_json()
            if not isinstance(msg, dict):
                continue
            
            msg_type = msg.get("type")
            if msg_type not in {"offer", "answer", "ice", "ping"}:
                logger.warning("[signal] %s@%s bad type: %r", role, room_id, msg_type)
                continue

            if msg_type == "ping":
                await _safe_send_json(ws, {"type": "pong", "count": room.active_peer_count()})
                continue

            # Tag message with sender
            msg["from"] = role

            target_id = msg.get("target") or msg.get("to")
            if target_id:
                # Direct message to specific target peer
                target_ws = room.peers.get(target_id)
                if target_ws:
                    ok = await _safe_send_json(target_ws, msg)
                    if not ok:
                        room.peers.pop(target_id, None)
            else:
                # Broadcast to all other peers in the room
                for peer_key, target_ws in list(room.peers.items()):
                    if peer_key == role:
                        continue
                    ok = await _safe_send_json(target_ws, msg)
                    if not ok:
                        room.peers.pop(peer_key, None)

    except WebSocketDisconnect:
        pass
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.warning("[signal] %s@%s relay error: %s", role, room_id, exc)
    finally:
        # Only remove if this socket is still registered
        if room.peers.get(role) is ws:
            room.peers.pop(role, None)

        curr_count = room.active_peer_count()
        # Broadcast peer-left notification to remaining participants
        for peer_key, target_ws in list(room.peers.items()):
            await _safe_send_json(target_ws, {
                "type": "peer-left",
                "peer": role,
                "count": curr_count,
                "max": MAX_PARTICIPANTS,
            })
        logger.info("[signal] %s@%s disconnected (remaining=%d)", role, room_id, curr_count)
