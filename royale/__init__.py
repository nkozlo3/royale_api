from flask import Flask

from .chat import chat_bp
from .cli import register_commands
from .config import load_config
from .extensions import db, migrate
from .routes import site_bp


def create_app(overrides=None):
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_mapping(load_config(app.instance_path))
    app.config.update(overrides or {})

    db.init_app(app)
    migrate.init_app(app, db)
    app.register_blueprint(site_bp)
    if app.config["CHAT_ENABLED"]:
        app.register_blueprint(chat_bp)
    register_commands(app)
    return app
