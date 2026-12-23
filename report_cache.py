"""The short cache in front of each report and database view.

Split out of serve_dashboard.py in 6.61 (the server subclasses it to say how
each report is fetched). Standard library only, and no console output: it
runs under the desktop app (pythonw).
"""

import logging
import threading
import time

from source_requests import SSRSError

log = logging.getLogger("permit_dashboard")

# Turns time.monotonic() into a time of day that, within one server run, never
# steps back when the computer's clock is set: what two reads' starts are
# compared by. A new run takes the clock as it is then.
_CLOCK_OFFSET = time.time() - time.monotonic()


class ReportCache:
    """Caches the SSRS bytes for a few seconds and collapses concurrent fetches.

    Three protections in one:
      * Time cache: within CACHE_TTL_SECONDS, return the stored copy instead of
        re-fetching - cheap protection against rapid repeated Refresh clicks.
      * Single-flight: if a fetch is already in progress, other threads wait for
        and share its result instead of launching their own PowerShell process.
        This stops a thundering herd from spawning N PowerShell processes at once.
      * Error cache: a failed fetch is remembered for ERROR_CACHE_TTL_SECONDS
        and re-raised, so an SSRS outage doesn't turn every Refresh click into
        a fresh 2-minute PowerShell timeout.
    """

    def __init__(self, ttl, error_ttl, wait_timeout, func=None):
        self.func = func            # what fetches the bytes (see _fetch)
        self.ttl = ttl
        self.error_ttl = error_ttl
        self.wait_timeout = wait_timeout
        self._lock = threading.Lock()
        self._fetch_lock = threading.Lock()
        self._data = None
        self._ts = 0.0
        self._error = None          # (http_code, message), not an exception
        self._error_ts = 0.0
        self._fetched_at = None     # wall-clock time (time.time()) of _data
        self._fetch_ms = None       # how long that fetch took (roadmap D2)
        self._read_started_at = None    # when that fetch began (_CLOCK_OFFSET)

    def fetched_at_for(self, data):
        """When `data` was fetched (time.time()), if it is this cache's copy."""
        with self._lock:
            return self._fetched_at if data is self._data else None

    def fetch_ms_for(self, data):
        """How many milliseconds fetching `data` took (query or report run,
        PowerShell and serialization together), if it is this cache's copy."""
        with self._lock:
            return self._fetch_ms if data is self._data else None

    def read_started_at_for(self, data):
        """When fetching `data` began, if it is this cache's copy. A caller
        that is handed the copy later, or that joined the fetch while it ran,
        gets the same time: the data is no newer for them (TRIAL-77)."""
        with self._lock:
            return self._read_started_at if data is self._data else None

    def _check_cached(self):
        """Return (data, True) if fresh, raise a fresh error, or return None."""
        now = time.monotonic()
        with self._lock:
            if (self.ttl > 0 and self._data is not None
                    and (now - self._ts) < self.ttl):
                return self._data, True
            error = None
            if (self.error_ttl > 0 and self._error is not None
                    and (now - self._error_ts) < self.error_ttl):
                error = self._error
        if error is not None:
            # Cache the facts, not the exception. Re-raising one shared
            # SSRSError instance across requests appends a new traceback to
            # it every time, so a burst of failures grows an ever-longer
            # chain of frames - and the request handling them all shares
            # mutable state on one object. A fresh exception per caller is
            # both cheaper and honest about where it came from.
            raise SSRSError(error[0], error[1])
        return None

    def get(self):
        cached = self._check_cached()
        if cached is not None:
            return cached

        # Only one thread fetches at a time; others wait here, then re-check
        # the cache so they pick up the just-fetched copy (or error) for free.
        # The wait is bounded: without a timeout, a slow upstream would park
        # every waiting request for the full fetch duration with nothing to
        # show for it. Better to fail one request quickly than to hold it.
        if not self._fetch_lock.acquire(timeout=self.wait_timeout):
            raise SSRSError(
                503,
                "The dashboard is already fetching the report and that fetch "
                "has not finished within %d seconds.\n\n"
                "Wait a moment and click Refresh again. If this keeps "
                "happening, the report server is responding very slowly."
                % self.wait_timeout,
            )
        try:
            cached = self._check_cached()
            if cached is not None:
                return cached

            started = time.monotonic()
            try:
                data = self._fetch()
            except SSRSError as exc:
                with self._lock:
                    self._error = (exc.http_code, exc.message)
                    self._error_ts = time.monotonic()
                raise
            with self._lock:
                self._data = data
                self._ts = time.monotonic()
                self._fetched_at = time.time()
                self._fetch_ms = int((time.monotonic() - started) * 1000)
                self._read_started_at = _CLOCK_OFFSET + started
                self._error = None
            log.info("Fetched %d bytes in %d ms", len(data or b""), self._fetch_ms)
            return data, False                  # freshly fetched from SSRS
        finally:
            self._fetch_lock.release()

    def _fetch(self):
        """The fresh bytes (raise SSRSError). The server's caches override
        this to fetch a report by URL or by function name."""
        return self.func()
