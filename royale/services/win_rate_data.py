"""The data behind the win rate page: only the decks it shows, not all we count."""

from datetime import timedelta

from sqlalchemy import func, select

from ..extensions import db
from ..models import Crawl, CrawlDeck
from .site_data import build_cards, build_tower_troops

FORM_NAMES = {"0": None, "1": "evolution", "2": "hero"}


def build_win_rate_data(window_days, min_games, min_players):
    """Add up the crawls of the last `window_days`, counted from the newest one."""
    newest = db.session.scalar(select(func.max(Crawl.until)))
    data = {
        "since": None,
        "until": None,
        "battles": 0,
        "min_games": min_games,
        "min_players": min_players,
        "cards": build_cards(),
        "tower_troops": build_tower_troops(),
        "decks": [],
    }
    if not newest:
        return data

    current = Crawl.until >= newest - timedelta(days=window_days)
    since, battles = db.session.execute(
        select(func.min(Crawl.since), func.sum(Crawl.battles)).where(current)
    ).one()
    data |= {
        "since": since.isoformat() + "Z",
        "until": newest.isoformat() + "Z",
        "battles": int(battles),
    }

    totals = db.session.execute(
        select(CrawlDeck.signature, func.sum(CrawlDeck.games), func.sum(CrawlDeck.wins))
        .join(Crawl, Crawl.id == CrawlDeck.crawl_id)
        .where(current)
        .group_by(CrawlDeck.signature)
        # Players are not stored, so those of different crawls can't be added up.
        .having(
            func.sum(CrawlDeck.games) >= min_games,
            func.max(CrawlDeck.players) >= min_players,
        )
        .order_by(func.sum(CrawlDeck.games).desc(), CrawlDeck.signature)
    ).all()
    # How the deck is arranged, from the crawl that saw it most.
    looks = {
        deck.signature: deck
        for deck in db.session.scalars(
            select(CrawlDeck)
            .join(Crawl, Crawl.id == CrawlDeck.crawl_id)
            .where(current, CrawlDeck.signature.in_([key for key, _, _ in totals]))
            .order_by(CrawlDeck.games)
        )
    }
    data["decks"] = [
        {
            "card_ids": [int(c) for c in looks[key].card_order.split(",")],
            "forms": [FORM_NAMES.get(f) for f in looks[key].forms.split(",")],
            "tower_troop_id": looks[key].tower_troop_id,
            "games": int(games),
            "wins": int(wins),
        }
        for key, games, wins in totals
    ]
    return data
