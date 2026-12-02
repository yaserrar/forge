import time
from collections import defaultdict, deque

from app.core.errors import TooManyRequests


class RateLimiter:
    """In-memory sliding window: fine for one process. Use Redis once there are several instances."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, limit: int, window_seconds: int) -> None:
        now = time.monotonic()
        hits = self._hits[key]
        while hits and now - hits[0] >= window_seconds:
            hits.popleft()
        if len(hits) >= limit:
            raise TooManyRequests("Too many requests, try again later")
        hits.append(now)

    def reset(self) -> None:
        self._hits.clear()


limiter = RateLimiter()
