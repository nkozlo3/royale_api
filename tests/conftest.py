import pytest

from royale import create_app
from royale.extensions import db
from royale.services.deck_store import upsert_cards

CARD_NAMES = [
    "Hog Rider", "Prince", "Princess", "Dark Prince", "Giant Snowball",
    "Fireball", "Skeletons", "Musketeer", "Cannon", "The Log", "Mini P.E.K.K.A",
]  # fmt: skip


def card(card_id, name):
    return {
        "id": card_id,
        "name": name,
        "rarity": "common",
        "elixir": 3,
        "picture_url": f"https://example.test/{card_id}.png",
        "evolution_picture_url": None,
        "hero_picture_url": None,
    }


@pytest.fixture
def app(tmp_path):
    """App with an empty SQLite database and cards 1-11 from CARD_NAMES."""
    app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 'test.db'}",
            "ROYALE_API_KEY": "test-key",
        }
    )
    with app.app_context():
        db.create_all()
        upsert_cards([card(i, name) for i, name in enumerate(CARD_NAMES, 1)])
        yield app
        db.session.remove()
        db.engine.dispose()


@pytest.fixture
def client(app):
    return app.test_client()
