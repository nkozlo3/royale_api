import pytest

from royale.config import load_config
from royale.extensions import db


@pytest.mark.parametrize("path", ["/", "/search/", "/war_decks/", "/win_rates/"])
def test_pages_render(client, path):
    assert client.get(path).status_code == 200


def test_migrations_and_seed_build_a_working_database(app):
    db.drop_all()
    run = app.test_cli_runner().invoke
    assert run(args=["db", "upgrade"]).exit_code == 0
    assert run(args=["db", "check"]).exit_code == 0  # models match migrations

    assert "Loaded 124 cards" in run(args=["seed"]).output
    assert run(args=["seed"]).exit_code == 1
    assert run(args=["seed", "--reset"]).exit_code == 0

    data = app.test_client().get("/decks.json").json
    assert len(data["decks"]) > 100
    assert len(data["tower_troops"]) == 4


def test_database_uri_from_parts_escapes_password(monkeypatch, tmp_path):
    monkeypatch.setenv("DATABASE_URL", "")
    for name, value in {"HOST": "db", "NAME": "r", "USER": "u", "PASSWORD": "p@/"}.items():
        monkeypatch.setenv(f"DB_{name}", value)
    uri = load_config(tmp_path)["SQLALCHEMY_DATABASE_URI"]
    assert uri.render_as_string(hide_password=False) == "mysql+pymysql://u:p%40%2F@db/r"
