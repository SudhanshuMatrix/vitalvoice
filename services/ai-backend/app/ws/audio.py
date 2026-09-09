import asyncio
import logging
import os

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException

from app.config import settings
from app.rooms import rooms as rooms_mgr
from app.services.distributor import AudioDistributor
from app.services.speechmatics import SpeechmaticsService

logger = logging.getLogger("vitalvoice.audio")

FRAME_BYTES = 1280  # 640 samples * 2 bytes PCM16 (40ms @ 16kHz)
_VALID_ROLES = frozenset({"patient", "clinician"})

router = APIRouter()


@router.websocket("/ws/audio/{role}/{room_id}")
async def audio_ingress(ws: WebSocket, role: str, room_id: str, mode: str = "") -> None:
    is_valid = True
    err_msg = ""
    status_code = 400

    if role not in _VALID_ROLES:
        is_valid = False
        err_msg = f"invalid role: {role}"
        status_code = 400
    else:
        room = rooms_mgr.get(room_id)
        if room is None:
            is_valid = False
            err_msg = f"unknown room: {room_id}"
            status_code = 404

    if not is_valid:
        dev_mode = (os.getenv("MODE") or os.getenv("ENV") or settings.env or "").lower() == "dev"
        if dev_mode:
            await ws.accept()
            await ws.send_json({"error": err_msg, "status": status_code})
            await ws.close(code=4000)
            return
        else:
            raise HTTPException(status_code=500, detail="Internal Server Error")

    await ws.accept()
    logger.info("[audio] incoming ws role=%s room=%s mode=%r", role, room_id, mode)

    if role not in room.audio_distributors:
        room.audio_distributors[role] = AudioDistributor()
    distributor = room.audio_distributors[role]

    # In-person: single mic captures both voices; enable speaker splitting so
    # diarization produces separate clinician / patient transcripts.
    split_speakers = mode == "inperson"

    # Spawn a Speechmatics task for this (room, role) if not already running.
    existing = room.speechmatics_tasks.get(role)
    if existing is None or existing.done():
        svc = SpeechmaticsService(
            api_key=settings.speechmatics_api_key.get_secret_value(),
            split_speakers=split_speakers,
        )
        task = asyncio.create_task(svc.start(room, role))
        room.speechmatics_tasks[role] = task
        logger.info(
            "[audio] %s@%s SM task spawned (split_speakers=%s)",
            role, room_id, split_speakers,
        )



    logger.info("[audio] %s@%s connected", role, room_id)
    n_frames = 0
    try:
        while True:
            data = await ws.receive_bytes()
            if len(data) != FRAME_BYTES:
                logger.warning(
                    "[audio] %s@%s bad frame size: %d (expected %d)",
                    role, room_id, len(data), FRAME_BYTES,
                )
                await ws.close(code=4400, reason="bad frame size")
                break
            distributor.publish(data)
            n_frames += 1
            if n_frames % 100 == 0:
                logger.info(
                    "[audio] %s@%s %dms ingested", role, room_id, n_frames * 40,
                )
    except WebSocketDisconnect:
        pass
    finally:
        logger.info(
            "[audio] %s@%s disconnected after %d frames (%dms)",
            role, room_id, n_frames, n_frames * 40,
        )
        task = room.speechmatics_tasks.get(role)
        if task and not task.done():
            task.cancel()
            try:
                await task
            except (asyncio.CancelledError, Exception):
                pass
            room.speechmatics_tasks.pop(role, None)
            logger.info("[audio] %s@%s SM task cancelled", role, room_id)


