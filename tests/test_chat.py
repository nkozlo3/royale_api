import pytest

import royale.chat
from royale import create_app
from royale.chat.coach import CoachError
from royale.extensions import db
from royale.services.deck_store import upsert_cards
from royale.services.export import export_site


@pytest.fixture(autouse=True)
def asked(monkeypatch):
    """Stand in for Gemini, so that no test calls it. Returns what it was asked."""
    calls = []

    def fake(api_key, model, slots, history, question):
        calls.append((slots, history, question))
        return "A fake answer."

    monkeypatch.setattr(royale.chat, "ask_gemini", fake)
    return calls


def make_app(tmp_path, enabled):
    return create_app(
        {
            "TESTING": True,
            "CHAT_ENABLED": enabled,
            "GEMINI_API_KEY": "fake-key",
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


def test_reply(chat, asked):
    history = [{"role": "user", "text": "Hi"}, {"role": "coach", "text": "Hello"}]
    response = chat.post(
        "/chat/messages", json={"message": "How do I play Hog?", "history": history}
    )
    assert response.json == {"reply": "A fake answer."}
    assert asked == [([], [("user", "Hi"), ("coach", "Hello")], "How do I play Hog?")]


@pytest.mark.parametrize(
    "history",
    [
        "x",
        [{"role": "user", "text": "a"}],
        [{"role": "coach", "text": "a"}, {"role": "user", "text": "b"}],
        [{"role": "user", "text": "a" * 1001}, {"role": "coach", "text": "b"}],
        [{"role": "user", "text": ""}, {"role": "coach", "text": "b"}],
        [{"role": "user", "text": "a"}, "b"],
        [{"role": "user", "text": "a"}, {"role": "coach", "text": "b"}] * 6,
    ],
)
def test_bad_history_is_rejected(chat, asked, history):
    body = {"message": "Hi", "history": history}
    assert chat.post("/chat/messages", json=body).status_code == 400
    assert not asked


def test_without_a_key_nothing_is_asked(chat, asked):
    chat.application.config["GEMINI_API_KEY"] = None
    response = chat.post("/chat/messages", json={"message": "Hi"})
    assert response.status_code == 503
    assert not asked


def test_errors_are_passed_on_to_the_player(chat, monkeypatch):
    def fail(*args):
        raise CoachError("Try later.")

    monkeypatch.setattr(royale.chat, "ask_gemini", fail)
    response = chat.post("/chat/messages", json={"message": "Hi"})
    assert (response.status_code, response.json["error"]) == (502, "Try later.")


@pytest.mark.parametrize("body", [{}, {"message": "  "}, {"message": 5}, {"message": "a" * 1001}, []])
def test_bad_messages_are_rejected(chat, body):
    assert chat.post("/chat/messages", json=body).status_code == 400


def ask(chat, deck):
    return chat.post("/chat/messages", json={"message": "Help", "deck": deck})


def test_deck_is_read_in_slot_order(chat, asked):
    assert ask(chat, [3, None, 1, None, None, None, None, None]).status_code == 200
    slots = asked[0][0]
    assert [(slot, card.name) for slot, card in slots] == [(0, "Card 3"), (2, "Card 1")]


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
