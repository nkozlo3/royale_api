"""Refreshing cards and decks from the Clash Royale API."""

import logging
from concurrent.futures import ThreadPoolExecutor

from .deck_store import (
    delete_old_decks,
    record_decks,
    upsert_cards,
    upsert_tower_troops,
)
from .royale_client import NotFoundError, RoyaleAPIError

log = logging.getLogger(__name__)

WORKERS = 8


def card_row(item):
    """Map an API card to our columns. Only some cards have a cost or forms."""
    icons = item["iconUrls"]
    return {
        "id": item["id"],
        "name": item["name"],
        "rarity": item["rarity"].lower(),
        "elixir": item.get("elixirCost"),
        "picture_url": icons["medium"],
        "evolution_picture_url": icons.get("evolutionMedium"),
        "hero_picture_url": icons.get("heroMedium"),
    }


def sync_cards(client):
    items = client.cards()
    if not items:
        # Carrying on would mark every card inactive.
        raise RoyaleAPIError("The API returned no cards.")
    upsert_cards([card_row(item) for item in items])
    upsert_tower_troops(
        [
            {"id": t["id"], "name": t["name"], "picture_url": t["iconUrls"]["medium"]}
            for t in client.tower_troops()
        ]
    )
    return len(items)


def sync_decks(client, location_ids, global_players, window_days):
    """Record top players' current decks, then delete decks nobody uses now."""
    players = client.top_players_last_season(global_players)
    for location_id in location_ids:
        players += client.top_players(location_id)
    tags = {p["tag"] for p in players}
    if not tags:
        raise RoyaleAPIError("The leaderboards returned no players.")

    def fetch(tag):
        try:
            player = client.player(tag)
        except NotFoundError:
            return None  # leaderboards keep listing accounts that are gone
        except RoyaleAPIError as error:
            log.warning("Skipping player %s: %s", tag, error)
            return None
        support = player.get("currentDeckSupportCards") or []
        card_ids = [card["id"] for card in player.get("currentDeck") or []]
        return card_ids, support[0]["id"] if support else None

    with ThreadPoolExecutor(WORKERS) as pool:
        sightings = [s for s in pool.map(fetch, sorted(tags)) if s]
    if not sightings:
        raise RoyaleAPIError("No player profile could be fetched.")

    counts = record_decks(sightings)
    counts["unavailable"] = len(tags) - len(sightings)
    counts["deleted"] = delete_old_decks(window_days)
    return counts
