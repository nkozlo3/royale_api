"""The chat's page and export. The answering is tested in tests/worker/."""

import pytest

from royale import create_app
from royale.extensions import db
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
def chat_app(tmp_path):
    app = make_app(tmp_path, True)
    with app.app_context():
        db.create_all()
        yield app
        db.session.remove()
        db.engine.dispose()


def test_chat_is_off_unless_enabled(tmp_path):
    client = make_app(tmp_path, False).test_client()
    assert client.get("/chat/").status_code == 404
    assert b"Coach" not in client.get("/search/").data
    assert b"coach-promo" not in client.get("/").data
    assert b"coach-preview" not in client.get("/").data
    assert b"data-coach" not in client.get("/search/").data


def test_page_and_link(chat_app):
    client = chat_app.test_client()
    page = client.get("/chat/").data
    assert b"challenges.cloudflare.com" in page
    assert b"an AI, not a person" in page
    assert b'href="/chat/"' in client.get("/search/").data
    assert b'data-coach="/chat/"' in client.get("/search/").data
    assert client.get("/chat/static/chat.js").status_code == 200


def test_home_page_announces_the_coach(chat_app):
    home = chat_app.test_client().get("/").data
    assert b'id="coach-promo"' in home
    assert b"coach-preview" in home


def test_export_includes_the_chat(chat_app, tmp_path):
    output = tmp_path / "dist"
    export_site(chat_app, output, min_decks=0)
    assert (output / "chat" / "index.html").is_file()
    assert (output / "chat" / "static" / "chat.js").is_file()


def test_export_leaves_the_chat_out_unless_enabled(app, tmp_path):
    output = tmp_path / "dist"
    export_site(app, output, min_decks=0)
    assert not list(output.rglob("*chat*"))
