"""Small in-memory sliding-window rate limiter (per process)."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from app.core.errors import AppError

_lock = threading.Lock()
_hits: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(
    key: str, limit: int, window_seconds: int = 60, *, record: bool = True
) -> None:
    now = time.monotonic()
    cutoff = now - window_seconds
    with _lock:
        bucket = _hits[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit:
            retry = max(1, int(window_seconds - (now - bucket[0])))
            raise AppError(
                429,
                "rate_limited",
                "Too many attempts. Please wait a moment and try again.",
                {"retry_after_seconds": retry},
                headers={"Retry-After": str(retry)},
            )
        if record:
            bucket.append(now)


def reset_rate_limits() -> None:
    with _lock:
        _hits.clear()
