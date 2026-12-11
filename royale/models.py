from datetime import datetime, timezone

from .extensions import db


def utcnow():
    """Current UTC time, naive because MySQL and SQLite store no timezone."""
    return datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)


class Card(db.Model):
    # Supercell's card id, not one we generate.
    id = db.Column(db.Integer, primary_key=True, autoincrement=False)
    name = db.Column(db.String(100), nullable=False)
    rarity = db.Column(db.String(20), nullable=False)
    elixir = db.Column(db.Integer)  # NULL for Mirror, whose cost varies
    picture_url = db.Column(db.String(255), nullable=False)
    # NULL while the card has no such form. Supercell adds forms over time, so
    # every sync overwrites both.
    evolution_picture_url = db.Column(db.String(255))
    hero_picture_url = db.Column(db.String(255))
    # False once the game API stops listing the card. Old decks still use it.
    active = db.Column(db.Boolean, nullable=False, default=True)


class Deck(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    # The eight card ids, sorted and comma-joined, so that the same deck in a
    # different order is recognised as a duplicate.
    signature = db.Column(db.String(100), nullable=False, unique=True)
    tower_troop_id = db.Column(db.Integer)
    times_seen = db.Column(db.Integer, nullable=False, default=1)
    first_seen = db.Column(db.DateTime, nullable=False, default=utcnow)
    last_seen = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)

    cards = db.relationship(
        "DeckCard", order_by="DeckCard.slot", cascade="all, delete-orphan"
    )


class DeckCard(db.Model):
    # The primary key finds the cards of a deck, the index the decks of a card.
    __table_args__ = (db.Index("ix_deck_card_card_id_deck_id", "card_id", "deck_id"),)

    deck_id = db.Column(
        db.Integer, db.ForeignKey("deck.id", ondelete="CASCADE"), primary_key=True
    )
    card_id = db.Column(db.Integer, db.ForeignKey("card.id"), primary_key=True)
    slot = db.Column(db.SmallInteger, nullable=False)  # 0-7, in-game order
