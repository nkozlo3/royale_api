"""Maintenance commands. They change data, so they are not web endpoints."""

import click
from flask import current_app
from sqlalchemy import delete, select

from .config import PROJECT_ROOT
from .extensions import db
from .models import Card, Deck, DeckCard, TowerTroop
from .services.crawl import crawl_battles
from .services.export import ExportError, export_site
from .services.royale_client import RoyaleAPIError, RoyaleClient
from .services.seed import seed_database
from .services.sync import sync_cards, sync_decks


def register_commands(app):
    app.cli.add_command(seed)
    app.cli.add_command(sync)
    app.cli.add_command(crawl)
    app.cli.add_command(export)


@click.command("seed")
@click.option("--reset", is_flag=True, help="Delete all cards and decks first.")
def seed(reset):
    """Load the bundled card and deck snapshot into the database."""
    if reset:
        for model in (DeckCard, Deck, Card, TowerTroop):
            db.session.execute(delete(model))
    elif db.session.scalar(select(Card.id).limit(1)):
        raise click.ClickException(
            "The database already has data. Use --reset to replace it."
        )
    cards, decks = seed_database()
    click.echo(f"Loaded {cards} cards and {decks} decks.")


@click.command("sync")
def sync():
    """Fetch current cards and top players' decks, and delete outdated decks."""
    config = current_app.config
    try:
        client = RoyaleClient(config["ROYALE_API_KEY"], config["ROYALE_API_URL"])
        # Cards first: decks may use cards released since the last run.
        click.echo(f"Updated {sync_cards(client)} cards.")
        counts = sync_decks(
            client,
            config["SYNC_LOCATION_IDS"],
            config["SYNC_GLOBAL_PLAYERS"],
            config["META_WINDOW_DAYS"],
        )
    except RoyaleAPIError as error:
        raise click.ClickException(str(error)) from error
    click.echo("Decks: " + ", ".join(f"{n} {what}" for what, n in counts.items()) + ".")


@click.command("crawl")
def crawl():
    """Count wins and games per deck in ranked battles since the last crawl."""
    config = current_app.config
    players = config["CRAWL_PLAYERS"]
    try:
        client = RoyaleClient(config["ROYALE_API_KEY"], config["ROYALE_API_URL"])
        with click.progressbar(length=players, label="Reading battle logs") as bar:
            result = crawl_battles(
                client,
                config["SYNC_GLOBAL_PLAYERS"],
                players,
                config["CRAWL_REQUESTS_PER_SECOND"],
                config["META_WINDOW_DAYS"],
                bar.update,
            )
    except RoyaleAPIError as error:
        raise click.ClickException(str(error)) from error
    click.echo(
        f"Counted {result.battles} ranked battles from {result.players} battle logs, "
        f"{result.since:%Y-%m-%d %H:%M} to {result.until:%Y-%m-%d %H:%M} UTC. "
        f"Stored {len(result.decks)} decks."
    )


@click.command("export")
def export():
    """Save the site as static files in dist/, ready to be published."""
    output = PROJECT_ROOT / "dist"
    try:
        decks = export_site(
            # The real app, not the proxy: the export sends requests to it.
            current_app._get_current_object(),
            output,
            current_app.config["MIN_EXPORT_DECKS"],
        )
    except ExportError as error:
        raise click.ClickException(str(error)) from error
    click.echo(f"Exported the site with {decks} decks to {output}.")
