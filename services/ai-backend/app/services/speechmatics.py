import asyncio
import logging
import time
from uuid import uuid4

logger = logging.getLogger("vitalvoice.speechmatics")

_default_client_factory = None

class SpeechmaticsService:
    api_key: str
    split_speakers: bool

    def __init__(
        self,
        api_key: str,
        split_speakers: bool = False,
        client_factory=None,
        segment_extractor=None,
        transcript_extractor=None,
    ):
        self.api_key = api_key
        self.split_speakers = split_speakers
        self.client_factory = client_factory or _default_client_factory or (lambda api_key: None)
        self.segment_extractor = segment_extractor or (lambda msg: [(None, msg)])
        self.transcript_extractor = transcript_extractor or (lambda msg: msg)

    async def start(self, room, role: str) -> None:
        logger.info("[SpeechmaticsService] Started session for room=%s role=%s", room.room_id, role)
        client = self.client_factory(self.api_key)
        if client is None:
            while True:
                await asyncio.sleep(3600)

        distributor = room.audio_distributors.get(role)
        if not distributor:
            return

        audio_queue = distributor.subscribe()

        async def add_partial_handler(msg):
            extracted = self.segment_extractor(msg)
            text = ""
            if isinstance(extracted, list):
                for item in extracted:
                    if isinstance(item, tuple):
                        text += item[1]
                    else:
                        text += str(item)
            else:
                text = str(extracted)

            evt = {
                "type": "transcript_partial",
                "role": role,
                "text": text,
                "ts_ms": int(time.time() * 1000),
            }
            await room.eventbus.publish(evt)

        async def add_final_handler(msg):
            text = self.transcript_extractor(msg)
            if not isinstance(text, str):
                text = str(text)
            utterance_id = str(uuid4())
            start_ms = room.now_ms()
            end_ms = start_ms + 1000

            evt = {
                "type": "transcript_final",
                "role": role,
                "text": text,
                "utterance_id": utterance_id,
                "start_ms": start_ms,
                "end_ms": end_ms,
                "ts_ms": int(time.time() * 1000),
            }
            room.transcripts.append(evt)
            await room.eventbus.publish(evt)

        @client.on("ADD_PARTIAL_TRANSCRIPT")
        def on_partial(msg):
            asyncio.create_task(add_partial_handler(msg))

        @client.on("ADD_TRANSCRIPT")
        def on_final(msg):
            asyncio.create_task(add_final_handler(msg))

        async with client as active_client:
            await active_client.start_session()
            while True:
                try:
                    chunk = await asyncio.wait_for(audio_queue.get(), timeout=0.1)
                    await active_client.send_audio(chunk)
                except asyncio.TimeoutError:
                    pass
                except asyncio.CancelledError:
                    await active_client.stop_session()
                    raise
