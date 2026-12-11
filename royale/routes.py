from flask import Blueprint, current_app, jsonify, render_template

from .services.site_data import build_site_data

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


@site_bp.get("/decks.json")
def decks():
    return jsonify(build_site_data(current_app.config["META_WINDOW_DAYS"]))
