"""The real SDK talking to a stand-in for Google's server: no key, no quota."""

import json
import logging
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace

import pytest

from royale.chat.coach import MODELS, CoachError, ask_gemini, deck_note


@pytest.fixture
def google(monkeypatch):
    server_state = SimpleNamespace(status=200, text="**Play** patiently.", requests=[])

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers["content-length"]))
            server_state.requests.append(json.loads(body))
            reply = {
                "id": "x",
                "status": "completed",
                "usage": {
                    "total_input_tokens": 11,
                    "total_thought_tokens": 22,
                    "total_output_tokens": 33,
                },
                "created": "2026-12-19T00:00:00Z",
                "updated": "2026-12-19T00:00:00Z",
                "steps": [
                    {
                        "type": "model_output",
                        "content": [{"type": "text", "text": server_state.text}],
                    }
                ],
            }
            if server_state.status != 200:
                reply = {"error": {"code": server_state.status, "message": "no"}}
            data = json.dumps(reply).encode()
            self.send_response(server_state.status)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("GOOGLE_GEMINI_BASE_URL", f"http://127.0.0.1:{server.server_port}")
    yield server_state
    server.shutdown()
    server.server_close()


def card(name, **fields):
    return SimpleNamespace(
        **{"name": name, "elixir": 3, "rarity": "rare", "evolution_picture_url": None,
           "hero_picture_url": None} | fields
    )  # fmt: skip


def ask(history=()):
    return ask_gemini("fake-key", "some-model", [], list(history), "And now?")


def test_request_and_reply(google):
    assert ask([("user", "Hi"), ("coach", "Hello")]) == "Play patiently."
    [sent] = google.requests
    assert sent["model"] == "some-model"
    assert sent["store"] is False
    assert "Deck Coach" in sent["system_instruction"]
    assert [step["type"] for step in sent["input"]] == ["user_input", "model_output", "user_input"]
    assert sent["input"][-1]["content"][0]["text"] == "And now?"


@pytest.mark.parametrize(
    "status, message", [(429, "free limit"), (403, "could not be used"), (500, "could not")]
)
def test_errors_are_explained_and_not_retried(google, status, message):
    google.status = status
    with pytest.raises(CoachError, match=message):
        ask()
    assert len(google.requests) == 1


@pytest.mark.parametrize("model", MODELS)
def test_each_model_thinks_as_little_as_it_can_unless_told_otherwise(google, model):
    ask_gemini("fake-key", model, [], [], "Hi")
    ask_gemini("fake-key", model, [], [], "Hi", effort="high")
    levels = [r["generation_config"]["thinking_level"] for r in google.requests]
    assert levels == [MODELS[model][1][0], "high"]


def test_timing_is_logged_without_the_conversation(google, caplog, monkeypatch):
    # Running migrations in another test switches off the loggers that exist.
    monkeypatch.setattr(logging.getLogger("royale.chat.coach"), "disabled", False)
    ask([("user", "secret question"), ("coach", "secret answer")])
    assert "Tokens: 11 in, 22 thinking, 33 out" in caplog.text
    assert "answered in" in caplog.text
    for private in ("secret", "And now?", "patiently", "fake-key"):
        assert private not in caplog.text


def test_empty_reply_is_an_error(google):
    google.text = ""
    with pytest.raises(CoachError):
        ask()


def test_deck_note_says_which_cards_are_special():
    both = {"evolution_picture_url": "e", "hero_picture_url": "h"}
    note = deck_note([(0, card("A", **both)), (1, card("B", **both)), (3, card("C", **both))])
    assert "A: 3 elixir, rare, evolved" in note
    assert "B: 3 elixir, rare, as hero" in note
    assert "C: 3 elixir, rare\n" in note
    assert "not added" in deck_note([])
    assert "not said which tower troop" in deck_note([])
    assert "crown towers: Cannoneer." in deck_note([], "Cannoneer")
    assert "crown towers: Cannoneer." in deck_note([(3, card("C"))], "Cannoneer")
