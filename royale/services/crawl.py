"""Counting how often decks are played and won in ranked battles.

Starts with last season's best players and continues with the opponents in
their battle logs. Only totals per deck are stored, no players or battles.
"""

import heapq
import logging
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from itertools import count

from sqlalchemy import delete, func, select

from ..extensions import db
from ..models import Crawl, CrawlDeck, utcnow
from .deck_store import DECK_SIZE, signature
from .royale_client import NotFoundError, RoyaleAPIError

log = logging.getLogger(__name__)

WORKERS = 8
BATCH_SIZE = 40
# The API's name for ranked 1v1. Ladder, clan wars, 2v2, drafts, events and
# friendly battles have other types.
RANKED = "pathOfLegend"
# The first crawl looks back this far; later ones at most this far.
MAX_LOOKBACK = timedelta(days=7)
# Most decks are played once or twice and would only fill the database.
MIN_GAMES_TO_STORE = 5


# Only the first slots of a deck can hold an evolution or hero.
FORM_SLOTS = 3
NORMAL, EVOLUTION, HERO = 0, 1, 2  # the API's `evolutionLevel` in battles


def arrange(cards):
    """Return the card ids in slot order, and the forms used in the first slots.

    Slot 1 is for an evolution, slot 2 for a hero, slot 3 for either. The API
    follows that except when an evolved champion is in slot 3: then it lists the
    other evolution second and a normal card first.
    """
    slots = [(card["id"], card.get("evolutionLevel", NORMAL)) for card in cards]
    if slots[0][1] == NORMAL and slots[1][1] == EVOLUTION:
        slots[0], slots[1] = slots[1], slots[0]
    special, rest = slots[:FORM_SLOTS], slots[FORM_SLOTS:]
    # The order of the other cards means nothing; sorting makes decks comparable.
    card_ids = [card_id for card_id, _ in special] + sorted(card_id for card_id, _ in rest)
    return tuple(card_ids), tuple(form for _, form in special)


class DeckTally:
    def __init__(self):
        self.games = self.wins = 0
        self.players = set()
        self.arrangements = Counter()
        self.tower_troops = Counter()


class BattleCounter:
    """Adds up ranked battles from `since` up to, not including, `until`."""

    def __init__(self, since, until):
        self.since, self.until = since, until
        self.decks = {}
        self._seen = set()

    @property
    def battles(self):
        return len(self._seen)

    def add(self, battle):
        """Count a battle, unless it is already counted or not relevant."""
        if battle["type"] != RANKED:
            return
        fought_at = datetime.strptime(battle["battleTime"], "%Y%m%dT%H%M%S.%fZ")
        if not self.since <= fought_at < self.until:
            return
        sides = battle["team"] + battle["opponent"]
        if len(sides) != 2 or any(len(s["cards"]) != DECK_SIZE for s in sides):
            return
        if sides[0]["crowns"] == sides[1]["crowns"]:
            return  # draws are very rare and say nothing about the decks
        # The same battle is in the logs of both players.
        key = (fought_at, *sorted(s["tag"] for s in sides))
        if key in self._seen:
            return
        self._seen.add(key)
        most_crowns = max(s["crowns"] for s in sides)
        for side in sides:
            self._add_side(side, won=side["crowns"] == most_crowns)

    def _add_side(self, side, won):
        card_ids = [card["id"] for card in side["cards"]]
        deck = self.decks.setdefault(signature(card_ids), DeckTally())
        deck.games += 1
        deck.wins += won
        deck.players.add(side["tag"])
        deck.arrangements[arrange(side["cards"])] += 1
        if support := side.get("supportCards"):
            deck.tower_troops[support[0]["id"]] += 1


def read_battle_logs(
    client, counter, seed_tags, max_players, per_second, on_progress=lambda done: None
):
    """Feed battle logs to `counter`, best league first. Returns how many were read.

    Raises RoyaleAPIError if most requests fail, for example when throttled.
    """

    def fetch(tag):
        try:
            return client.battle_log(tag)
        except NotFoundError:
            return []  # leaderboards keep listing accounts that are gone
        except RoyaleAPIError as error:
            log.warning("Skipping a battle log: %s", error)
            return None

    # Highest league first, then in the order found. Seeds come before all.
    order = count()
    known = set(seed_tags)
    queue = [(float("-inf"), next(order), tag) for tag in dict.fromkeys(seed_tags)]
    requested = read = 0
    with ThreadPoolExecutor(WORKERS) as pool:
        while queue and requested < max_players:
            started = time.monotonic()
            size = min(BATCH_SIZE, len(queue), max_players - requested)
            tags = [heapq.heappop(queue)[2] for _ in range(size)]
            logs = [entry for entry in pool.map(fetch, tags) if entry is not None]
            if len(logs) < size / 2:
                raise RoyaleAPIError("Most battle logs could not be read. Try later.")
            requested += size
            read += len(logs)
            for battle in (b for entry in logs for b in entry):
                counter.add(battle)
                if battle["type"] != RANKED:
                    continue
                for opponent in battle["opponent"]:
                    if opponent["tag"] not in known:
                        known.add(opponent["tag"])
                        league = battle.get("leagueNumber") or 0
                        heapq.heappush(queue, (-league, next(order), opponent["tag"]))
            on_progress(size)
            time.sleep(max(0, size / per_second - (time.monotonic() - started)))
    return read


def build_crawl_deck(key, deck):
    card_ids, forms = deck.arrangements.most_common(1)[0][0]
    return CrawlDeck(
        signature=key,
        card_order=",".join(map(str, card_ids)),
        forms=",".join(map(str, forms)),
        tower_troop_id=next((t for t, _ in deck.tower_troops.most_common(1)), None),
        games=deck.games,
        wins=deck.wins,
        players=len(deck.players),
    )


def crawl_battles(
    client, seed_players, max_players, per_second, window_days, on_progress=lambda done: None
):
    """Run one crawl, store its totals and delete those older than the window.

    Counts only battles since the previous crawl, so none is counted twice.
    Nothing is stored if the crawl fails or is interrupted.
    """
    now = utcnow()
    previous = db.session.scalar(select(func.max(Crawl.until)))
    db.session.commit()  # don't keep a transaction open while crawling
    since = max(previous or datetime.min, now - MAX_LOOKBACK)

    counter = BattleCounter(since, now)
    seeds = [p["tag"] for p in client.top_players_last_season(seed_players)]
    read = read_battle_logs(client, counter, seeds, max_players, per_second, on_progress)
    if not counter.battles:
        raise RoyaleAPIError("No new ranked battles were found.")

    crawl = Crawl(since=since, until=now, players=read, battles=counter.battles)
    crawl.decks = [
        build_crawl_deck(key, deck)
        for key, deck in counter.decks.items()
        if deck.games >= MIN_GAMES_TO_STORE
    ]
    db.session.add(crawl)

    old = Crawl.until < now - timedelta(days=window_days)
    # Children first: SQLite does not enforce ON DELETE CASCADE by default.
    db.session.execute(
        delete(CrawlDeck).where(CrawlDeck.crawl_id.in_(select(Crawl.id).where(old)))
    )
    db.session.execute(delete(Crawl).where(old))
    db.session.commit()
    return crawl
