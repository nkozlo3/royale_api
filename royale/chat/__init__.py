"""The deck coach chat. Local only for now.

It is its own blueprint, with its own templates and static files, so that
`flask export` (which saves the `site` blueprint) does not publish it. create_app
only registers it when CHAT_ENABLED is set.
"""

import math
from pathlib import Path

from flask import Blueprint, current_app, jsonify, render_template, request
from sqlalchemy import select

from ..extensions import db
from ..models import Card, TowerTroop
from ..services.deck_store import DECK_SIZE
from .coach import MODELS, CoachError, ask_gemini, efforts
from .knowledge import find_notes
from .protection import RateLimiter, Signer

MAX_MESSAGE_LENGTH = 1000
# Earlier messages sent along for follow-up questions: five questions and answers.
MAX_HISTORY = 10
MAX_REPLY_LENGTH = 8000
# Comfortably more than a question with the longest history.
MAX_REQUEST_BYTES = 256 * 1024

chat_bp = Blueprint(
    "chat",
    __name__,
    url_prefix="/chat",
    template_folder="templates",
    static_folder="static",
)


def model_names():
    """The models to choose from as {id: name}, including the configured default."""
    default = current_app.config["GEMINI_MODEL"]
    names = {model: name for model, (name, _) in MODELS.items()}
    return names if default in names else {default: default, **names}


def read_model(value):
    """Return the model to ask. Only those on the menu: others might cost money."""
    if value is None:
        return current_app.config["GEMINI_MODEL"]
    if not isinstance(value, str) or value not in model_names():
        raise ValueError("That model is not available.")
    return value


def read_effort(value, model):
    """Return how hard the model should think, or None for its quickest level."""
    if value is None:
        return None
    if value not in efforts(model):
        raise ValueError("That effort level is not available for this model.")
    return value


def read_deck(value):
    """Return the deck sent with a message as a list of (slot, Card).

    `value` is a list with a card id or None per slot, or None without a deck.
    Never trust it: it can be anything. Raises ValueError with a message to show.
    """
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > DECK_SIZE:
        raise ValueError("That is not a deck.")
    ids = [card_id for card_id in value if card_id is not None]
    # type() rather than isinstance(): True and False are ints too.
    if any(type(card_id) is not int for card_id in ids) or len(set(ids)) != len(ids):
        raise ValueError("That is not a deck.")
    # All cards, not only these: a huge number would crash a database query.
    cards = {card.id: card for card in db.session.scalars(select(Card))}
    if not set(ids) <= cards.keys():
        raise ValueError("That deck has a card this site does not know.")
    return [(slot, cards[c]) for slot, c in enumerate(value) if c is not None]


def read_history(value):
    """Return the earlier messages sent with a question as (role, text) pairs.

    The browser keeps the conversation, so anyone can make one up: it must be
    questions and answers in turn, within limits, or ValueError is raised. An
    answer we did not sign is left out along with its question: it could put words
    in the coach's mouth. That also happens to honest ones after a restart.
    """
    if value is None:
        return []
    problem = ValueError("Please reload the page to start a new conversation.")
    if not isinstance(value, list) or len(value) > MAX_HISTORY or len(value) % 2:
        raise problem
    history = []
    for i, turn in enumerate(value):
        role, limit = ("coach", MAX_REPLY_LENGTH) if i % 2 else ("user", MAX_MESSAGE_LENGTH)
        text = turn.get("text") if isinstance(turn, dict) else None
        if not isinstance(text, str) or not 0 < len(text) <= limit or turn.get("role") != role:
            raise problem
        history.append((role, text))
    signer = current_app.extensions["chat_signer"]
    pairs = zip(history[::2], history[1::2], value[1::2])
    return [
        turn
        for question, answer, sent in pairs
        if signer.is_genuine(answer[1], sent.get("signature"))
        for turn in (question, answer)
    ]


def read_tower_troop(value):
    """Return the name of the tower troop sent with a message, or None without one.

    Raises ValueError for anything but the id of a known tower troop.
    """
    if value is None:
        return None
    names = {troop.id: troop.name for troop in db.session.scalars(select(TowerTroop))}
    if type(value) is not int or value not in names:
        raise ValueError("That tower troop is not known here.")
    return names[value]


@chat_bp.record_once
def set_up(state):
    config = state.app.config
    state.app.extensions["chat_limiter"] = RateLimiter(
        config["CHAT_PER_MINUTE"], config["CHAT_PER_DAY"]
    )
    state.app.extensions["chat_signer"] = Signer()


@chat_bp.before_request
def limit_size():
    request.max_content_length = MAX_REQUEST_BYTES


@chat_bp.get("/")
def page():
    return render_template(
        "chat/chat.html",
        max_length=MAX_MESSAGE_LENGTH,
        models={m: (name, efforts(m)) for m, name in model_names().items()},
        default_model=current_app.config["GEMINI_MODEL"],
    )


@chat_bp.post("/messages")
def send_message():
    # get_json only accepts application/json, which other websites cannot send
    # here without permission.
    try:
        body = request.get_json()
    except RecursionError:  # absurdly deeply nested
        body = None
    message = body.get("message") if isinstance(body, dict) else None
    if not isinstance(message, str) or not message.strip():
        return jsonify(error="Type a message first."), 400
    if len(message) > MAX_MESSAGE_LENGTH:
        return jsonify(error=f"Keep it under {MAX_MESSAGE_LENGTH} characters."), 400
    try:
        deck = read_deck(body.get("deck"))
        history = read_history(body.get("history"))
        tower_troop = read_tower_troop(body.get("towerTroop"))
        model = read_model(body.get("model"))
        effort = read_effort(body.get("effort"), model)
    except ValueError as error:
        return jsonify(error=str(error)), 400

    config = current_app.config
    if not config["GEMINI_API_KEY"]:
        return jsonify(error="The server was started without GEMINI_API_KEY."), 503
    # Last, so that only questions that reach the model count.
    refusal = current_app.extensions["chat_limiter"].take(request.remote_addr)
    if refusal:
        reason, wait = refusal
        return jsonify(error=reason), 429, {"Retry-After": str(math.ceil(wait))}
    notes = find_notes(
        config["GEMINI_API_KEY"],
        message,
        history,
        deck,
        db.session.scalars(select(Card).where(Card.active)).all(),
        Path(current_app.instance_path) / "coach_embeddings.json",
        config["META_WINDOW_DAYS"],
        config["WIN_RATE_MIN_GAMES"],
        tower_troop,
    )
    try:
        reply = ask_gemini(
            config["GEMINI_API_KEY"],
            model,
            deck,
            history,
            message,
            notes,
            tower_troop,
            effort,
        )
    except CoachError as error:
        return jsonify(error=str(error)), 502
    reply = reply[:MAX_REPLY_LENGTH]
    signature = current_app.extensions["chat_signer"].sign(reply)
    return jsonify(reply=reply, signature=signature)
