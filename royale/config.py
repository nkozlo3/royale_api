import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import URL

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def load_config(instance_path):
    """Build the app config from the environment (and .env, if present)."""
    # Read before .env on purpose: the chat is local only, and turning it on for
    # one `flask run` must not also add its link to the exported site.
    chat_enabled = os.getenv("CHAT_ENABLED") == "1"
    # Also read before .env: this key belongs in the terminal, not in a file.
    gemini_api_key = os.getenv("GEMINI_API_KEY")
    load_dotenv(PROJECT_ROOT / ".env")
    return {
        "CHAT_ENABLED": chat_enabled,
        "GEMINI_API_KEY": gemini_api_key,
        # Questions per minute from one visitor, and per day from everyone.
        "CHAT_PER_MINUTE": int(os.getenv("CHAT_PER_MINUTE") or 5),
        "CHAT_PER_DAY": int(os.getenv("CHAT_PER_DAY") or 100),
        "GEMINI_MODEL": os.getenv("GEMINI_MODEL") or "gemini-3.5-flash-lite",
        "SQLALCHEMY_DATABASE_URI": _database_uri(instance_path),
        # MySQL drops idle connections; check them before use.
        "SQLALCHEMY_ENGINE_OPTIONS": {"pool_pre_ping": True},
        "ROYALE_API_KEY": os.getenv("ROYALE_API_KEY"),
        "ROYALE_API_URL": os.getenv("ROYALE_API_URL")
        or "https://api.clashroyale.com/v1",
        # Countries whose Path of Legends leaderboards `flask sync` reads.
        "SYNC_LOCATION_IDS": [57000122, 57000249],
        # How many of last season's best players worldwide it reads as well.
        # The API returns at most 1000 at once.
        "SYNC_GLOBAL_PLAYERS": 1000,
        # How many players' battle logs `flask crawl` reads, and how fast. The
        # API has a rate limit but does not say what it is; 20 per second is fine.
        "CRAWL_PLAYERS": 10_000,
        "CRAWL_REQUESTS_PER_SECOND": 20,
        # A deck nobody has used for this long is no longer "meta": searches
        # leave it out and `flask sync` deletes it. `flask crawl` likewise deletes
        # win rate data older than this.
        "META_WINDOW_DAYS": 30,
        # Decks with fewer games or different players than this get no win rate:
        # it would mostly show luck, or how good a few players are.
        "WIN_RATE_MIN_GAMES": 100,
        "WIN_RATE_MIN_PLAYERS": 20,
        # `flask export` refuses to build a site with fewer decks than this.
        "MIN_EXPORT_DECKS": 100,
    }


def _database_uri(instance_path):
    if url := os.getenv("DATABASE_URL"):
        return url
    if host := os.getenv("DB_HOST"):
        return URL.create(
            "mysql+pymysql",
            username=os.getenv("DB_USER"),
            password=os.getenv("DB_PASSWORD"),
            host=host,
            database=os.getenv("DB_NAME"),
        )
    Path(instance_path).mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{Path(instance_path) / 'royale.db'}"
