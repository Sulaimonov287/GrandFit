"""
In-process WebSocket connection manager.

One user may have several open tabs/devices, so we keep a set of sockets per user.
For horizontal scaling (several API workers) replace the in-memory fan-out with
Redis Pub/Sub: publish to `club:<id>` / `user:<id>` channels and let every worker
forward to its own local sockets — the public API of this class stays the same.
"""

import asyncio
import logging
from collections import defaultdict

from fastapi import WebSocket

log = logging.getLogger("grandfit.ws")


class ConnectionManager:
    def __init__(self) -> None:
        self._sockets: dict[int, set[WebSocket]] = defaultdict(set)
        self._club_of: dict[int, int] = {}
        self._lock = asyncio.Lock()

    def is_online(self, user_id: int) -> bool:
        return bool(self._sockets.get(user_id))

    def online_in_club(self, club_id: int) -> list[int]:
        return [uid for uid, cid in self._club_of.items() if cid == club_id and self._sockets.get(uid)]

    async def connect(self, ws: WebSocket, user_id: int, club_id: int) -> None:
        await ws.accept()
        async with self._lock:
            first = not self._sockets[user_id]
            self._sockets[user_id].add(ws)
            self._club_of[user_id] = club_id
        if first:
            await self.broadcast_club(club_id, {"type": "presence", "user_id": user_id, "online": True}, exclude=user_id)
        log.info("ws connect user=%s (tabs=%d)", user_id, len(self._sockets[user_id]))

    async def disconnect(self, ws: WebSocket, user_id: int) -> None:
        async with self._lock:
            self._sockets[user_id].discard(ws)
            last = not self._sockets[user_id]
            club_id = self._club_of.get(user_id)
            if last:
                self._sockets.pop(user_id, None)
                self._club_of.pop(user_id, None)
        if last and club_id is not None:
            await self.broadcast_club(club_id, {"type": "presence", "user_id": user_id, "online": False}, exclude=user_id)

    async def send_to(self, user_id: int, payload: dict) -> None:
        for ws in list(self._sockets.get(user_id, ())):
            try:
                await ws.send_json(payload)
            except Exception:  # broken pipe: drop silently, disconnect() will clean up
                self._sockets[user_id].discard(ws)

    async def send_many(self, user_ids, payload: dict) -> None:
        await asyncio.gather(*(self.send_to(uid, payload) for uid in set(user_ids)))

    async def broadcast_club(self, club_id: int, payload: dict, exclude: int | None = None) -> None:
        await self.send_many([u for u in self.online_in_club(club_id) if u != exclude], payload)


manager = ConnectionManager()
