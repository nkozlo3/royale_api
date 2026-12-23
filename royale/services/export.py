"""Saving the site as plain files that any web host can serve."""

import shutil
from pathlib import Path

# Security headers, in the format Cloudflare reads from the published folder.
HEADERS_FILE = Path(__file__).resolve().parent.parent / "_headers"


class ExportError(RuntimeError):
    pass


def export_site(app, output, min_decks):
    """Replace the folder `output` with the exported site.

    Returns the number of decks. Raises ExportError, leaving `output` as it was,
    if a page fails or there are suspiciously few decks.
    """
    client = app.test_client()
    chat = "chat" in app.blueprints
    files = {}
    for rule in app.url_map.iter_rules():
        if not rule.endpoint.startswith(("site.", "chat.page")):
            continue
        response = client.get(rule.rule)
        if response.status_code != 200:
            raise ExportError(f"{rule.rule} returned {response.status_code}.")
        name = rule.rule.lstrip("/")
        if not name or name.endswith("/"):
            name += "index.html"
        files[name] = response
    decks = len(files["decks.json"].json["decks"])
    if decks < min_decks:
        raise ExportError(
            f"Only {decks} decks in the database, expected at least {min_decks}. "
            "Run `flask sync` first."
        )

    shutil.rmtree(output, ignore_errors=True)
    shutil.copytree(app.static_folder, output / "static")
    if chat:
        shutil.copytree(app.blueprints["chat"].static_folder, output / "chat" / "static")
    shutil.copy(HEADERS_FILE, output / "_headers")
    for name, response in files.items():
        path = output / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(response.data)
    return decks
