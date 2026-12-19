"""Finding what the site knows about a question, to send along with it (RAG).

- Cards: notes for those in the deck or named in the question, found by name.
- The deck: its win rate, if the same eight cards were seen in ranked battles.
- Strategy: the sections of notes/strategy.md closest in meaning to the question.
"""

import hashlib
import json
import logging
import math
import re
from datetime import timedelta
from pathlib import Path

from sqlalchemy import func, select

from ..extensions import db
from ..models import Crawl, CrawlDeck
from ..services.deck_store import DECK_SIZE, signature

log = logging.getLogger("royale.chat.coach")

NOTES = Path(__file__).resolve().parent / "notes"
EMBEDDING_MODEL = "gemini-embedding-001"
EMBEDDING_TIMEOUT_MS = 10_000
MAX_CARDS = 16
SECTIONS_PER_QUESTION = 3
TOWER_SECTION = "Tower troops"


def card_notes():
    return json.loads((NOTES / "cards.json").read_text())


def strategy_sections():
    """The strategy notes as (title, text) pairs."""
    parts = re.split(r"^## ", (NOTES / "strategy.md").read_text(), flags=re.MULTILINE)
    return [tuple(s.strip() for s in part.split("\n", 1)) for part in parts if part.strip()]


def words(text):
    """ "The P.E.K.K.A's" -> " the pekka s " """
    text = text.lower().replace(".", "")
    return " " + " ".join(re.findall(r"[a-z0-9]+", text)) + " "


def mentioned_cards(text, cards):
    """The cards named in `text`. "Dark Prince" does not also count as "Prince"."""
    rest = words(text)
    found = []
    for card in sorted(cards, key=lambda c: -len(c.name)):
        name = words(card.name).strip().removeprefix("the ")
        # Allow "musketeers" for Musketeer and "archer" for Archers.
        pattern = rf" {re.escape(name.removesuffix('s'))}s? "
        rest, count = re.subn(pattern, " | ", rest)
        if count:
            found.append(card)
    return found


def deck_record(slots, window_days, min_games):
    """How these eight cards did in ranked battles, or None without enough games."""
    newest = db.session.scalar(select(func.max(Crawl.until)))
    if len(slots) != DECK_SIZE or not newest:
        return None
    games, wins = db.session.execute(
        select(func.sum(CrawlDeck.games), func.sum(CrawlDeck.wins))
        .join(Crawl, Crawl.id == CrawlDeck.crawl_id)
        .where(
            Crawl.until >= newest - timedelta(days=window_days),
            CrawlDeck.signature == signature([card.id for _, card in slots]),
        )
    ).one()
    if not games or games < min_games:
        return None
    return (
        f"These exact eight cards won {wins / games:.0%} of {games} recent ranked games "
        "on record, counting every tower troop."
    )


def embed(client, texts, task):
    from google.genai import types

    response = client.models.embed_content(
        model=EMBEDDING_MODEL,
        contents=texts,
        config=types.EmbedContentConfig(task_type=task),
    )
    return [embedding.values for embedding in response.embeddings]


def section_vectors(client, sections, cache):
    """Embeddings of the sections, stored in `cache` until the notes change."""
    texts = [f"{title}\n{text}" for title, text in sections]
    key = hashlib.sha256(json.dumps([EMBEDDING_MODEL, texts]).encode()).hexdigest()
    try:
        saved = json.loads(cache.read_text())
        if saved["key"] == key:
            return saved["vectors"]
    except (OSError, ValueError, KeyError):
        pass  # not made yet, or unreadable: make it again
    vectors = embed(client, texts, "RETRIEVAL_DOCUMENT")
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps({"key": key, "vectors": vectors}))
    return vectors


def similarity(a, b):
    """Cosine similarity."""
    size = math.hypot(*a) * math.hypot(*b)
    return sum(x * y for x, y in zip(a, b)) / size if size else 0.0


def closest_sections(api_key, query, cache):
    """The strategy sections that fit `query` best, or none if the search fails."""
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(
                timeout=EMBEDDING_TIMEOUT_MS,
                retry_options=types.HttpRetryOptions(attempts=1),
            ),
        )
        sections = strategy_sections()
        vectors = section_vectors(client, sections, cache)
        [wanted] = embed(client, [query], "RETRIEVAL_QUERY")
    except Exception as error:  # an answer without these notes beats no answer
        log.warning("Strategy search failed: %s", type(error).__name__)
        return []
    ranked = sorted(zip(vectors, sections), key=lambda v: -similarity(wanted, v[0]))
    return [section for _, section in ranked[:SECTIONS_PER_QUESTION]]


def find_notes(
    api_key, question, history, slots, cards, cache, window_days, min_games, tower_troop=None
):
    """The text to give the model along with the question."""
    # A follow-up like "and on defence?" only makes sense with the question before.
    asked = [text for role, text in history if role == "user"][-1:] + [question]
    query = "\n".join(asked)

    notes = card_notes()
    wanted = [card for _, card in slots] + mentioned_cards(query, cards)
    names = list(dict.fromkeys(c.name for c in wanted if c.name in notes))[:MAX_CARDS]
    sections = closest_sections(api_key, query, cache)
    # With a tower troop chosen, what we know about them is always relevant.
    if tower_troop and TOWER_SECTION not in [title for title, _ in sections]:
        sections += [s for s in strategy_sections() if s[0] == TOWER_SECTION]
    record = deck_record(slots, window_days, min_games)
    log.info(
        "Notes used: %d cards; strategy: %s",
        len(names),
        ", ".join(title for title, _ in sections) or "none",
    )

    parts = []
    if record:
        parts.append(record)
    if names:
        parts.append("Cards:\n" + "\n".join(f"- {n}: {notes[n]}" for n in names))
    parts += [f"{title}: {text}" for title, text in sections]
    return "\n\n".join(parts)
