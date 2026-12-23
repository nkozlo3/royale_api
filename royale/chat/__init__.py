"""The deck coach chat's page and its files.

The answers come from the Cloudflare Worker in worker/, not from Flask. This is its
own blueprint so that it is only part of the site, and of `flask export`, when
CHAT_ENABLED is set.
"""

from flask import Blueprint, render_template

# The longest question the Worker accepts (worker/chat.ts).
MAX_MESSAGE_LENGTH = 1000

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
