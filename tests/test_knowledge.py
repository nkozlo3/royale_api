import json
from datetime import datetime
from types import SimpleNamespace

from royale.chat import knowledge
from royale.config import PROJECT_ROOT
from royale.extensions import db
from royale.models import Crawl, CrawlDeck

ALL_CARDS = [
    SimpleNamespace(id=c["id"], name=c["name"])
    for c in json.loads((PROJECT_ROOT / "data" / "cards.json").read_text())
]


def named(text):
    return sorted(c.name for c in knowledge.mentioned_cards(text, ALL_CARDS))


def test_cards_named_in_a_question():
    assert named("How do I beat a Dark Prince?") == ["Dark Prince"]
    assert named("prince vs princess") == ["Prince", "Princess"]
    assert named("Is the mini pekka good against PEKKA?") == ["Mini P.E.K.K.A", "P.E.K.K.A"]
    assert named("log or archer, or three musketeers") == ["Archers", "The Log", "Three Musketeers"]
    assert named("what is a logical opening?") == []


def test_notes_are_about_real_cards():
    assert set(knowledge.card_notes()) <= {card.name for card in ALL_CARDS}
    titles = [title for title, _ in knowledge.strategy_sections()]
    assert len(titles) == len(set(titles)) > 10
    assert all(text for _, text in knowledge.strategy_sections())


def test_sections_are_ranked_by_similarity_and_cached(monkeypatch, tmp_path):
    batches = []

    def fake_embed(client, texts, task):
        batches.append(task)
        return [[1.0, 0.0] if "Spells" in text else [0.0, 1.0] for text in texts]

    monkeypatch.setattr(knowledge, "embed", fake_embed)
    cache = tmp_path / "vectors.json"
    for _ in range(2):
        found = knowledge.closest_sections("fake-key", "Spells?", cache)
        assert found[0][0] == "Spells" and len(found) == 3
    # The notes are embedded once, each question every time.
    assert batches == ["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY", "RETRIEVAL_QUERY"]


def test_a_failed_search_still_gives_card_notes(app, monkeypatch, tmp_path):
    def fail(*args):
        raise RuntimeError("quota")

    monkeypatch.setattr(knowledge, "embed", fail)
    notes = knowledge.find_notes(
        "fake-key", "How about Hog Rider?", [], [], ALL_CARDS, tmp_path / "v.json", 30, 100
    )
    assert notes.startswith("Cards:\n- Hog Rider:")


def test_tower_troop_section_is_included_when_one_is_chosen(app, monkeypatch, tmp_path):
    monkeypatch.setattr(knowledge, "closest_sections", lambda *args: [])
    ask = ("fake-key", "Help", [], [], ALL_CARDS, tmp_path / "v.json", 30, 100)
    assert "Tower troops:" not in knowledge.find_notes(*ask)
    assert "Tower troops:" in knowledge.find_notes(*ask, "Cannoneer")


def test_record_of_the_exact_deck(app):
    slots = [(i, SimpleNamespace(id=i)) for i in range(1, 9)]
    assert knowledge.deck_record(slots, 30, 100) is None
    now = datetime(2026, 12, 19)
    crawl = Crawl(since=now, until=now, players=1, battles=200)
    crawl.decks = [
        CrawlDeck(signature="1,2,3,4,5,6,7,8", card_order="", forms="", games=200, wins=110, players=30)
    ]
    db.session.add(crawl)
    db.session.commit()
    assert "won 55% of 200" in knowledge.deck_record(slots, 30, 100)
    assert knowledge.deck_record(slots, 30, 500) is None
    assert knowledge.deck_record(slots[:7], 30, 100) is None
