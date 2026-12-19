"""Minimal client for the official Clash Royale API."""

from urllib.parse import quote

import requests
from requests.adapters import HTTPAdapter
from urllib3.util import Retry

TIMEOUT_SECONDS = 10


class RoyaleAPIError(RuntimeError):
    pass


class NotFoundError(RoyaleAPIError):
    pass


class RoyaleClient:
    def __init__(self, api_key, base_url, pool_size=8):
        if not api_key:
            raise RoyaleAPIError("ROYALE_API_KEY is not set.")
        self._base_url = base_url.rstrip("/")
        self._session = requests.Session()
        self._session.headers["Authorization"] = f"Bearer {api_key}"
        # Back off and retry when throttled or when the API is briefly down.
        retry = Retry(
            total=4, backoff_factor=1, status_forcelist=(429, 500, 502, 503, 504)
        )
        adapter = HTTPAdapter(max_retries=retry, pool_maxsize=pool_size)
        self._session.mount("https://", adapter)
        self._session.mount("http://", adapter)

    def _get(self, path):
        try:
            response = self._session.get(self._base_url + path, timeout=TIMEOUT_SECONDS)
        except requests.RequestException as error:
            raise RoyaleAPIError(f"GET {path} failed: {error}") from error
        if response.status_code == 403:
            raise RoyaleAPIError(
                f"GET {path} was refused (403). Check that ROYALE_API_KEY is valid "
                f"and was created for this machine's IP address. {response.text}"
            )
        if response.status_code == 404:
            raise NotFoundError(f"GET {path} returned 404.")
        if not response.ok:
            raise RoyaleAPIError(f"GET {path} returned {response.status_code}.")
        try:
            return response.json()
        except requests.JSONDecodeError as error:
            raise RoyaleAPIError(f"GET {path} did not return JSON.") from error

    def cards(self):
        return self._get("/cards")["items"]

    def tower_troops(self):
        return self._get("/cards")["supportItems"]

    def top_players(self, location_id):
        return self._get(f"/locations/{location_id}/pathoflegend/players")["items"]

    def top_players_last_season(self, limit):
        """Best players worldwide in the latest finished season.

        The API has no worldwide ranking for the season in progress.
        """
        season = max(s["id"] for s in self._get("/locations/global/seasons")["items"])
        path = f"/locations/global/pathoflegend/{season}/rankings/players"
        return self._get(f"{path}?limit={limit}")["items"]

    def player(self, tag):
        return self._get(f"/players/{quote(tag, safe='')}")

    def battle_log(self, tag):
        """The player's last 30 to 40 battles of any kind, newest first."""
        return self._get(f"/players/{quote(tag, safe='')}/battlelog")
