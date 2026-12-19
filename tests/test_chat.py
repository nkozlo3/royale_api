import pytest

from royale import create_app
from royale.extensions import db
from royale.services.deck_store import upsert_cards
from royale.services.export import export_site


def make_app(tmp_path, enabled):
    return create_app(
        {
            "TESTING": True,
            "CHAT_ENABLED": enabled,
            "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 'chat.db'}",
        }
    )


@pytest.fixture
def chat(tmp_path):
    """Client of an app with the chat on and cards 1-9."""
    app = make_app(tmp_path, True)
    with app.app_context():
        db.create_all()
        upsert_cards(
            [
                {"id": i, "name": f"Card {i}", "rarity": "common", "picture_url": "x"}
                for i in range(1, 10)
            ]
        )
        yield app.test_client()
        db.session.remove()
        db.engine.dispose()


def test_chat_is_off_unless_enabled(tmp_path):
    client = make_app(tmp_path, False).test_client()
    assert client.get("/chat/").status_code == 404
    assert client.post("/chat/messages", json={"message": "hi"}).status_code == 404
    assert b"Coach" not in client.get("/search/").data
    assert b"coach-promo" not in client.get("/").data
    assert b"coach-preview" not in client.get("/").data


def test_page_and_link(chat):
    assert chat.get("/chat/").status_code == 200
    assert b'href="/chat/"' in chat.get("/search/").data
    assert chat.get("/chat/static/chat.js").status_code == 200


def test_home_page_announces_the_coach(chat):
    home = chat.get("/").data
    assert b'id="coach-promo"' in home
    assert b"coach-preview" in home


def test_reply(chat):
    response = chat.post("/chat/messages", json={"message": "How do I play Hog?"})
    assert response.status_code == 200
    assert response.json["reply"]


@pytest.mark.parametrize("body", [{}, {"message": "  "}, {"message": 5}, {"message": "a" * 1001}, []])
def test_bad_messages_are_rejected(chat, body):
    assert chat.post("/chat/messages", json=body).status_code == 400


def ask(chat, deck):
    return chat.post("/chat/messages", json={"message": "Help", "deck": deck})


def test_deck_is_read_in_slot_order(chat):
    response = ask(chat, [3, None, 1, None, None, None, None, None])
    assert "2 of 8 cards: Card 3, Card 1." in response.json["reply"]


@pytest.mark.parametrize(
    "deck", ["1,2", {}, [1, 1], [True], [1.0], ["1"], [99], [10**30], list(range(1, 10))]
)
def test_bad_decks_are_rejected(chat, deck):
    assert ask(chat, deck).status_code == 400


def test_only_json_is_accepted(chat):
    assert chat.post("/chat/messages", data={"message": "hi"}).status_code == 415


def test_export_leaves_the_chat_out(app, tmp_path):
    output = tmp_path / "dist"
    export_site(app, output, min_decks=0)
    assert not list(output.rglob("*chat*"))
