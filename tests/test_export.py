from datetime import timedelta

import pytest
from sqlalchemy import event, select

from royale.extensions import db
from royale.models import Card, Deck
from royale.services.deck_store import record_decks
from royale.services.export import ExportError, export_site

RARE = [8, 2, 1, 4, 5, 6, 7, 9]
POPULAR = [1, 3, 4, 5, 6, 7, 8, 9]


@pytest.fixture(autouse=True)
def decks(app):
    record_decks([(RARE, 159), (POPULAR, 159), (POPULAR, 159)])


def exported_decks(client):
    return [d["card_ids"] for d in client.get("/decks.json").json["decks"]]


def test_decks_are_sorted_by_popularity_and_keep_card_order(client):
    assert exported_decks(client) == [POPULAR, RARE]


def test_cards_have_their_elixir_cost(client):
    assert {card["elixir"] for card in client.get("/decks.json").json["cards"]} == {3}


def test_evolution_goes_first_if_an_evolved_champion_is_third(client):
    """RARE starts with cards 8, 2, 1; only card 1 can be the champion."""

    def change(card_id, **fields):
        for field, value in fields.items():
            setattr(db.session.get(Card, card_id), field, value)
        db.session.commit()
        return exported_decks(client)[1]

    swapped = [2, 8, *RARE[2:]]
    assert change(2, evolution_picture_url="e") == RARE
    assert change(1, evolution_picture_url="e") == RARE  # not a champion
    assert change(1, rarity="champion") == swapped
    assert change(2, hero_picture_url="h") == RARE  # a hero belongs in slot 2
    assert exported_decks(client)[0] == POPULAR


def test_window_is_relative_to_newest_deck(client):
    """Old data is still served, but decks far older than the rest are not."""
    ages = {2: 400, 1: 500}  # times_seen -> days
    for deck in db.session.scalars(select(Deck)):
        deck.last_seen -= timedelta(days=ages[deck.times_seen])
    db.session.commit()
    assert exported_decks(client) == [POPULAR]


def test_empty_database(client):
    for deck in db.session.scalars(select(Deck)):
        db.session.delete(deck)
    db.session.commit()
    data = client.get("/decks.json").json
    assert data["decks"] == [] and data["updated_at"] is None


def test_query_count_does_not_depend_on_number_of_decks(client):
    statements = []
    event.listen(
        db.engine, "before_cursor_execute", lambda *args: statements.append(args[2])
    )
    assert len(exported_decks(client)) == 2
    assert len(statements) == 4


def test_export_contains_only_the_public_site(app, tmp_path):
    output = tmp_path / "dist"
    (output / "old").mkdir(parents=True)
    assert export_site(app, output, min_decks=2) == 2

    files = {str(p.relative_to(output)) for p in output.rglob("*") if p.is_file()}
    assert {f for f in files if not f.startswith("static/")} == {
        "index.html",
        "search/index.html",
        "war_decks/index.html",
        "win_rates/index.html",
        "decks.json",
        "win_rates.json",
        "_headers",
    }
    assert {f.rsplit(".")[-1] for f in files if f.startswith("static/")} == {
        "css",
        "js",
        "png",
    }
    secret = app.config["ROYALE_API_KEY"].encode()
    assert not any(secret in (output / f).read_bytes() for f in files)


def test_refused_export_keeps_the_previous_one(app, tmp_path):
    (tmp_path / "index.html").write_text("previous")
    with pytest.raises(ExportError, match="Only 2 decks"):
        export_site(app, tmp_path, min_decks=3)
    assert (tmp_path / "index.html").read_text() == "previous"


def test_site_cannot_be_used_to_change_data(app):
    for rule in app.url_map.iter_rules():
        assert rule.methods <= {"GET", "HEAD", "OPTIONS"}
