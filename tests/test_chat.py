import pytest

from royale import create_app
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
    return make_app(tmp_path, True).test_client()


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


def test_only_json_is_accepted(chat):
    assert chat.post("/chat/messages", data={"message": "hi"}).status_code == 415


def test_export_leaves_the_chat_out(app, tmp_path):
    output = tmp_path / "dist"
    export_site(app, output, min_decks=0)
    assert not list(output.rglob("*chat*"))
