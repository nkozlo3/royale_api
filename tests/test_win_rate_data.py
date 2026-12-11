from datetime import timedelta

import pytest

from royale.extensions import db
from royale.models import Crawl, CrawlDeck, utcnow
from royale.services.deck_store import signature

A = [8, 2, 1, 4, 5, 6, 7, 9]
B = [1, 3, 4, 5, 6, 7, 8, 9]


def add_crawl(days_ago, battles, *decks):
    """Each deck is (card ids, forms, games, wins, players)."""
    until = utcnow() - timedelta(days=days_ago)
    rows = [
        CrawlDeck(
            signature=signature(ids),
            card_order=",".join(map(str, ids)),
            forms=forms,
            tower_troop_id=159,
            games=games,
            wins=wins,
            players=players,
        )
        for ids, forms, games, wins, players in decks
    ]
    since = until - timedelta(days=2)
    db.session.add(Crawl(since=since, until=until, players=9, battles=battles, decks=rows))
    db.session.commit()
    return since, until


@pytest.fixture
def get(client):
    return lambda: client.get("/win_rates.json").json


def test_without_crawls(get):
    data = get()
    assert (data["since"], data["battles"], data["decks"]) == (None, 0, [])


def test_crawls_are_added_up(get):
    since, _ = add_crawl(3, 1000, (A, "1,2,1", 70, 40, 25), (B, "0,0,0", 500, 250, 90))
    _, until = add_crawl(0, 2000, (A[::-1], "1,0,2", 80, 50, 22))
    data = get()
    assert data["battles"] == 3000
    assert (data["since"], data["until"]) == (since.isoformat() + "Z", until.isoformat() + "Z")
    assert [(d["games"], d["wins"]) for d in data["decks"]] == [(500, 250), (150, 90)]
    # Arranged as in the crawl that saw the deck most.
    assert data["decks"][1]["card_ids"] == A[::-1]
    assert data["decks"][1]["forms"] == ["evolution", None, "hero"]


def test_only_decks_with_enough_games_and_players_are_published(get):
    add_crawl(0, 1000, (A, "0,0,0", 99, 60, 50), (B, "0,0,0", 100, 60, 19))
    assert get()["decks"] == []
    add_crawl(1, 1000, (A, "0,0,0", 1, 0, 1), (B, "0,0,0", 5, 0, 20))
    assert [d["games"] for d in get()["decks"]] == [105, 100]


def test_old_crawls_are_left_out(get):
    add_crawl(31, 1000, (A, "0,0,0", 500, 300, 50))
    add_crawl(0, 1000, (B, "0,0,0", 200, 100, 50))
    data = get()
    assert data["battles"] == 1000
    assert [d["games"] for d in data["decks"]] == [200]


def test_nothing_unneeded_is_published(get):
    add_crawl(0, 1000, (A, "0,0,0", 200, 100, 50))
    assert set(get()["decks"][0]) == {"card_ids", "forms", "tower_troop_id", "games", "wins"}
