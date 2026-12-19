"""Filling an empty database from the JSON snapshots in data/."""

import json
from datetime import datetime

from ..config import PROJECT_ROOT
from ..extensions import db
from .deck_store import build_deck, upsert_cards, upsert_tower_troops

DATA_DIR = PROJECT_ROOT / "data"


def seed_database():
    """Load the snapshots and return (number of cards, number of decks)."""
    cards = json.loads((DATA_DIR / "cards.json").read_text())
    decks = json.loads((DATA_DIR / "decks.json").read_text())

    upsert_cards(cards)
    upsert_tower_troops(json.loads((DATA_DIR / "tower_troops.json").read_text()))
    for deck in decks:
        db.session.add(
            build_deck(
                deck["card_ids"],
                tower_troop_id=deck["tower_troop_id"],
                times_seen=deck["times_seen"],
                first_seen=datetime.fromisoformat(deck["first_seen"]),
                last_seen=datetime.fromisoformat(deck["last_seen"]),
            )
        )
    db.session.commit()
    return len(cards), len(decks)
