"""Limits on how the chat can be used.

The counts and the signing key live in this process: they start again with the
server and are not shared between several server processes. That is enough to run
the chat locally, not to put it online.
"""

import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from threading import Lock

MINUTE = 60
DAY = 24 * 60 * MINUTE


class RateLimiter:
    """At most `per_minute` questions per visitor and `per_day` from everyone."""

    def __init__(self, per_minute, per_day, clock=time.monotonic):
        self.per_minute, self.per_day, self.clock = per_minute, per_day, clock
        self.recent = defaultdict(deque)  # visitor -> times of the last minute
        self.today = deque()  # times of the last 24 hours, from everyone
        self.lock = Lock()

    def take(self, visitor):
        """Count a question and return None, or say why it is one too many.

        The reason comes as (message, seconds until it is worth trying again).
        """
        with self.lock:
            now = self.clock()
            while self.today and now - self.today[0] >= DAY:
                self.today.popleft()
            # Forget visitors who have been quiet, so the list does not grow.
            for name, times in list(self.recent.items()):
                while times and now - times[0] >= MINUTE:
                    times.popleft()
                if not times:
                    del self.recent[name]

            if len(self.today) >= self.per_day:
                return "The coach has answered all it can for today.", DAY - (now - self.today[0])
            times = self.recent[visitor]
            if len(times) >= self.per_minute:
                wait = MINUTE - (now - times[0])
                return "Too many questions at once. Wait a minute and try again.", wait
            times.append(now)
            self.today.append(now)
            return None


class Signer:
    """Marks the coach's replies, to tell them from made-up ones sent back to us."""

    def __init__(self):
        self._key = secrets.token_bytes(32)

    def sign(self, reply):
        # surrogatepass: the text comes from outside and may not be valid Unicode.
        data = reply.encode("utf-8", "surrogatepass")
        return hmac.new(self._key, data, hashlib.sha256).hexdigest()

    def is_genuine(self, reply, signature):
        return isinstance(signature, str) and hmac.compare_digest(
            self.sign(reply).encode(), signature.encode("utf-8", "surrogatepass")
        )
