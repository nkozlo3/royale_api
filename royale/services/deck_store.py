"""Writing cards and decks to the database."""

from datetime import timedelta

from sqlalchemy import delete, select

from ..extensions import db
from ..models import Card, Deck, DeckCard, TowerTroop, utcnow

DECK_SIZE = 8


def signature(card_ids):
    return ",".join(map(str, sorted(card_ids)))


def build_deck(card_ids, **fields):
    return Deck(
        signature=signature(card_ids),
        cards=[DeckCard(card_id=c, slot=slot) for slot, c in enumerate(card_ids)],
        **fields,
    )


def upsert_cards(rows):
    """Insert or update cards; any card missing from `rows` becomes inactive."""
    existing = {c.id: c for c in db.session.scalars(select(Card))}
    for row in rows:
        card = existing.pop(row["id"], None)
        if card is None:
            card = Card(id=row["id"])
            db.session.add(card)
        for field, value in row.items():
            setattr(card, field, value)
        card.active = True
    for card in existing.values():
        card.active = False
    db.session.commit()


def upsert_tower_troops(rows):
    """Insert or update tower troops. None are removed: old decks may use them."""
    for row in rows:
        db.session.merge(TowerTroop(**row))
    db.session.commit()


def record_decks(sightings):
    """Store (card_ids, tower_troop_id) pairs, counting repeats of known decks.

    Returns the number of new, repeated and skipped (incomplete or containing
    an unknown card) decks.
    """
    known_cards = set(db.session.scalars(select(Card.id)))
    counts = {"new": 0, "repeated": 0, "skipped": 0}

    valid = []
    for card_ids, tower_troop_id in sightings:
        unique = set(card_ids)
        if len(card_ids) == len(unique) == DECK_SIZE and unique <= known_cards:
            valid.append((card_ids, tower_troop_id))
        else:
            counts["skipped"] += 1

    wanted = {signature(card_ids) for card_ids, _ in valid}
    decks = {
        d.signature: d
        for d in db.session.scalars(select(Deck).where(Deck.signature.in_(wanted)))
    }
    now = utcnow()
    for card_ids, tower_troop_id in valid:
        key = signature(card_ids)
        if deck := decks.get(key):
            deck.times_seen += 1
            deck.last_seen = now
            deck.tower_troop_id = tower_troop_id or deck.tower_troop_id
            counts["repeated"] += 1
        else:
            decks[key] = build_deck(
                card_ids,
                tower_troop_id=tower_troop_id,
                times_seen=1,
                first_seen=now,
                last_seen=now,
            )
            db.session.add(decks[key])
            counts["new"] += 1
    db.session.commit()
    return counts


def delete_old_decks(window_days):
    """Delete decks not seen for `window_days` and return how many."""
    old = Deck.last_seen < utcnow() - timedelta(days=window_days)
    # Children first: SQLite does not enforce ON DELETE CASCADE by default.
    db.session.execute(
        delete(DeckCard).where(DeckCard.deck_id.in_(select(Deck.id).where(old)))
    )
    deleted = db.session.execute(delete(Deck).where(old)).rowcount
    db.session.commit()
    return deleted
