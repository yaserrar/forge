import time

import pytest

from app.core.errors import TooManyRequests
from app.core.rate_limit import RateLimiter


def test_blocks_after_the_limit_then_frees_up(monkeypatch: pytest.MonkeyPatch) -> None:
    now = 1000.0
    monkeypatch.setattr(time, "monotonic", lambda: now)
    limiter = RateLimiter()
    limiter.check("login:1.2.3.4", limit=2, window_seconds=60)
    limiter.check("login:1.2.3.4", limit=2, window_seconds=60)
    with pytest.raises(TooManyRequests):
        limiter.check("login:1.2.3.4", limit=2, window_seconds=60)
    limiter.check("login:5.6.7.8", limit=2, window_seconds=60)  # another key has its own budget

    now += 60  # the window slid past the first hits
    limiter.check("login:1.2.3.4", limit=2, window_seconds=60)
