"""The data the browser needs. This is everything the public gets to see."""

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from ..extensions import db
from ..models import Card, Deck


def build_site_data(window_days):
    """Return all cards, and current decks from most to least popular.

    "Current" counts back from the newest deck rather than from today, so the
    bundled snapshot and a site that was not updated for a while still work.
    """
    cards = db.session.scalars(select(Card).order_by(Card.id))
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
        "cards": [
            {
                "id": c.id,
                "name": c.name,
                "rarity": c.rarity,
                "picture_url": c.picture_url,
                "evolution_picture_url": c.evolution_picture_url,
                "hero_picture_url": c.hero_picture_url,
                "active": c.active,
            }
            for c in cards
        ],
        "decks": [
            {
                "card_ids": [dc.card_id for dc in d.cards],
                "tower_troop_id": d.tower_troop_id,
            }
            for d in decks
        ],
    }
