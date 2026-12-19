"""The deck coach chat. Local only for now.

It is its own blueprint, with its own templates and static files, so that
`flask export` (which saves the `site` blueprint) does not publish it. create_app
only registers it when CHAT_ENABLED is set.
"""

from flask import Blueprint, jsonify, render_template, request

MAX_MESSAGE_LENGTH = 1000
PLACEHOLDER_REPLY = (
    "This is a placeholder reply. The coach is not connected to an AI model yet."
)

chat_bp = Blueprint(
    "chat",
    __name__,
    url_prefix="/chat",
    template_folder="templates",
    static_folder="static",
)


@chat_bp.get("/")
def page():
    return render_template("chat/chat.html", max_length=MAX_MESSAGE_LENGTH)


@chat_bp.post("/messages")
def send_message():
    # get_json only accepts application/json, which other websites cannot send
    # here without permission.
    body = request.get_json()
    message = body.get("message") if isinstance(body, dict) else None
    if not isinstance(message, str) or not message.strip():
        return jsonify(error="Type a message first."), 400
    if len(message) > MAX_MESSAGE_LENGTH:
        return jsonify(error=f"Keep it under {MAX_MESSAGE_LENGTH} characters."), 400
    return jsonify(reply=PLACEHOLDER_REPLY)
