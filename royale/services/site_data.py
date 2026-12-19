"""The data the browser needs. This is everything the public gets to see."""

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from ..extensions import db
from ..models import Card, Deck, TowerTroop


def build_cards():
    return [
        {
            "id": c.id,
            "name": c.name,
            "rarity": c.rarity,
            "elixir": c.elixir,
            "picture_url": c.picture_url,
            "evolution_picture_url": c.evolution_picture_url,
            "hero_picture_url": c.hero_picture_url,
            "active": c.active,
        }
        for c in db.session.scalars(select(Card).order_by(Card.id))
    ]


def build_tower_troops():
    return [
        {"id": t.id, "name": t.name, "picture_url": t.picture_url}
        for t in db.session.scalars(select(TowerTroop).order_by(TowerTroop.id))
    ]


def in_slot_order(card_ids, cards):
    """Undo the API's odd order for decks with an evolved champion in slot 3.

    It then lists the other evolution second instead of first. `arrange` in
    crawl.py does the same for battles, which say what form each card had. Player
    profiles do not, so here it has to follow from which forms the cards have.
    """
    first, second, third = (cards[card_id] for card_id in card_ids[:3])
    if (
        third["rarity"] == "champion"
        and third["evolution_picture_url"]
        and second["evolution_picture_url"]
        and not second["hero_picture_url"]
    ):
        return [second["id"], first["id"], *card_ids[2:]]
    return card_ids


def build_site_data(window_days):
    """Return all cards, and current decks from most to least popular.

    "Current" counts back from the newest deck rather than from today, so the
    bundled snapshot and a site that was not updated for a while still work.
    """
    cards = build_cards()
    cards_by_id = {card["id"]: card for card in cards}
    newest = db.session.scalar(select(func.max(Deck.last_seen)))
    decks = []
    if newest:
        decks = db.session.scalars(
            select(Deck)
            .where(Deck.last_seen >= newest - timedelta(days=window_days))
            .order_by(Deck.times_seen.desc(), Deck.last_seen.desc(), Deck.id)
            .options(selectinload(Deck.cards))
        )
    return {
        "updated_at": newest.isoformat() + "Z" if newest else None,
        "cards": cards,
        "tower_troops": build_tower_troops(),
        "decks": [
            {
                "card_ids": in_slot_order([dc.card_id for dc in d.cards], cards_by_id),
                "tower_troop_id": d.tower_troop_id,
            }
            for d in decks
        ],
    }
