from flask import Blueprint, current_app, jsonify, render_template

from .services.site_data import build_site_data
from .services.win_rate_data import build_win_rate_data

# `flask export` saves every route here as a file, so each must work without
# parameters and must be fine for anyone to see.
site_bp = Blueprint("site", __name__)


@site_bp.get("/")
def home():
    return render_template("home.html")


@site_bp.get("/search/")
def search():
    return render_template("search.html")


@site_bp.get("/war_decks/")
def war_decks():
    return render_template("war_decks.html")


@site_bp.get("/win_rates/")
def win_rates():
    return render_template("win_rates.html")


@site_bp.get("/decks.json")
def decks():
    return jsonify(build_site_data(current_app.config["META_WINDOW_DAYS"]))


@site_bp.get("/win_rates.json")
def win_rate_data():
    config = current_app.config
    return jsonify(
        build_win_rate_data(
            config["META_WINDOW_DAYS"],
            config["WIN_RATE_MIN_GAMES"],
            config["WIN_RATE_MIN_PLAYERS"],
        )
    )
