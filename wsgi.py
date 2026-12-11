"""Entry point for `flask ...` commands and gunicorn (`gunicorn wsgi:app`)."""

from royale import create_app

app = create_app()
