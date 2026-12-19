from datetime import timedelta

import pytest
from sqlalchemy import func, select

from royale.extensions import db
from royale.models import Card, Deck, DeckCard, TowerTroop, utcnow
from royale.services import sync
from royale.services.royale_client import RoyaleAPIError


def api_card(card_id, name="Knight", **extra):
    return {
        "id": card_id,
        "name": name,
        "rarity": "common",
        "iconUrls": {"medium": "m.png"},
        **extra,
    }


class FakeClient:
    def __init__(self, cards=(), players=None):
        self._cards, self._players = cards, players or {}

    def cards(self):
        return self._cards

    def tower_troops(self):
        return [{"id": 159, "name": "Cannoneer", "iconUrls": {"medium": "t.png"}}]

    def top_players(self, location_id):
        return [{"tag": tag} for tag in self._players]

    def top_players_last_season(self, limit):
        return [{"tag": tag} for tag in self._players][:limit]

    def player(self, tag):
        if self._players[tag] is None:
            raise RoyaleAPIError("boom")
        return self._players[tag]


def player(card_ids, tower=159):
    return {
        "currentDeck": [{"id": i} for i in card_ids],
        "currentDeckSupportCards": [{"id": tower}] if tower else [],
    }


def forms(card_id):
    card = db.session.get(Card, card_id)
    return card.evolution_picture_url, card.hero_picture_url


def with_forms(evolution=None, hero=None):
    item = api_card(1, elixirCost=3)
    if evolution:
        item["iconUrls"]["evolutionMedium"] = evolution
    if hero:
        item["iconUrls"]["heroMedium"] = hero
    return item


def sync_decks(players):
    return sync.sync_decks(FakeClient(players=players), [1, 2], 1000, window_days=30)


def test_sync_cards_inserts_updates_and_retires(app):
    sync.sync_cards(FakeClient([with_forms(), api_card(50, "Mirror")]))
    assert db.session.get(Card, 1).name == "Knight"
    assert db.session.get(Card, 50).elixir is None
    assert not db.session.get(Card, 2).active


def test_sync_cards_stores_tower_troops(app):
    for _ in range(2):  # a second sync updates rather than duplicates
        sync.sync_cards(FakeClient([with_forms()]))
    troop = db.session.scalars(select(TowerTroop)).one()
    assert (troop.id, troop.name, troop.picture_url) == (159, "Cannoneer", "t.png")
    assert app.test_client().get("/decks.json").json["tower_troops"][0]["name"] == "Cannoneer"


def test_card_forms_follow_the_api_over_time(app):
    for expected in [(None, None), ("e", None), ("e", "h"), (None, "h"), (None, None)]:
        sync.sync_cards(FakeClient([with_forms(*expected)]))
        assert forms(1) == expected


def test_empty_card_list_retires_nothing(app):
    with pytest.raises(RoyaleAPIError):
        sync.sync_cards(FakeClient([]))
    assert db.session.get(Card, 1).active


def test_sync_decks_counts_and_skips(app):
    deck = [1, 2, 3, 4, 5, 6, 7, 8]
    players = {
        "#A": player(deck),
        "#B": player(deck[::-1], tower=None),  # same deck, other order
        "#C": player(deck[:5]),  # incomplete
        "#D": player([*deck[:7], 999]),  # unknown card
        "#E": None,  # request fails
    }
    # The same players are on three leaderboards but must be counted once.
    assert sync_decks(players) == {
        "new": 1, "repeated": 1, "skipped": 2, "unavailable": 1, "deleted": 0,
    }  # fmt: skip

    stored = db.session.scalars(select(Deck)).one()
    assert (stored.times_seen, stored.tower_troop_id) == (2, 159)


def test_sync_decks_fails_if_every_player_fails(app):
    with pytest.raises(RoyaleAPIError):
        sync_decks({"#A": None})


def test_sync_deletes_only_decks_not_seen_recently(app):
    stale, recent, current = [1, 2, 3, 4, 5, 6, 7], [2, 3, 4, 5, 6, 7, 8], [3, 4, 5, 6, 7, 8, 9]
    players = {"#A": player([*stale, 11]), "#B": player([*recent, 11])}
    sync_decks(players | {"#C": player([*current, 11])})
    for deck, days in zip(db.session.scalars(select(Deck).order_by(Deck.id)), (31, 29, 31)):
        deck.last_seen = utcnow() - timedelta(days=days)
    db.session.commit()

    # The third deck is as old as the first, but somebody is using it again.
    assert sync_decks({"#C": player([*current, 11])})["deleted"] == 1
    assert db.session.scalar(select(func.count(Deck.id))) == 2
    assert db.session.scalar(select(func.count()).select_from(DeckCard)) == 16


def test_failed_sync_deletes_nothing(app):
    sync_decks({"#A": player([1, 2, 3, 4, 5, 6, 7, 8])})
    db.session.scalars(select(Deck)).one().last_seen = utcnow() - timedelta(days=99)
    db.session.commit()
    with pytest.raises(RoyaleAPIError):
        sync_decks({"#A": None})
    assert db.session.scalar(select(func.count(Deck.id))) == 1
