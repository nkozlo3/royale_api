# Clash Royale Deck Creator

A site for finding Clash Royale decks that top players actually use.

- **Find Meta Decks**: search decks by the cards they must or must not contain,
  leave out tower troops, at random or by popularity, and open one in the game with a click.
- **Home**: the best decks, the most used cards and your war decks at a glance.
- **Finish Your War Decks**: build four decks that share no cards. Pick the cards
  you want and fill the rest from meta decks, or paste a deck link from the game.
- **Deck Win Rates**: how often decks are played and won in ranked battles, by many
  more players. Sort by usage, by win rate favoring decks with more games, or by pure
  win rate, and filter by cards.

Slot 1 of a deck shows an evolution and slot 2 a hero. Slot 3 shows an evolution,
or a hero if the card has no evolution.

## How it works

```
your computer (private)                           Netlify (public)
Clash Royale API -> flask sync -> SQLite database
                                    -> flask export -> HTML, JS, decks.json -> visitors
```

The live site is a folder of plain files. Visitors download the list of decks and
their browser does the searching. The database and the API key never leave your
computer, so there is nothing online that a visitor could change.

## Set up your computer

Tested on Python 3.13 and 3.14. Publishing and the JavaScript tests need Node
22.13 or newer.

```sh
python3 -m venv venv
source venv/bin/activate
pip install -r requirements-dev.txt

flask db upgrade     # create the database, instance/royale.db
flask seed           # load the bundled decks from December 2026
flask run --debug    # http://localhost:5000
```

To get current decks, create a key at https://developer.clashroyale.com, copy
`.env.example` to `.env`, put the key in it as `ROYALE_API_KEY` and run
`flask sync`. A key only works from the IP address it was created for.

Run the tests with `python -m pytest` and `node --test tests/js/*.test.mjs`.

## Deck coach (local only)

A chat about decks and the game, answered by Google's Gemini. It is off unless
`CHAT_ENABLED=1` is set, and `flask export` leaves it out. In your own terminal:

```sh
read -rsp "Gemini API key: " GEMINI_API_KEY; echo; export GEMINI_API_KEY
CHAT_ENABLED=1 flask run
```

With each question the model also gets notes about the cards involved
(`royale/chat/notes/cards.json`), the closest sections of
`royale/chat/notes/strategy.md` and, for a full deck, its recorded win rate. Edit
the notes freely; restart the server afterwards.

The page has menus for three free models and how much effort they put into an
answer; `gemini-3.5-flash-lite` is selected unless `GEMINI_MODEL` says otherwise.

One visitor can ask 5 questions a minute and everyone together 100 a day; change
this with `CHAT_PER_MINUTE` and `CHAT_PER_DAY`. These counts reset when the server
restarts. `python -m royale.chat.redteam` sends the real model some hostile
questions so that you can read how it answers.

The key is only read from the environment, never from `.env`. Create one at
https://aistudio.google.com/apikey. Before putting the chat online, read Google's
API terms: they restrict apps that people under 18 are likely to use.

Still missing before the chat could go online: a CAPTCHA, limits that survive
restarts and cover all server processes, usage monitoring, a privacy notice, and a
model provider whose terms allow the audience.

## Layout

```
publish.sh            crawl, sync, export and upload in one step
wsgi.py               entry point for flask
royale/
  __init__.py         create_app()
  config.py           settings, read from the environment or .env
  models.py           Card, TowerTroop, Deck, DeckCard, Crawl, CrawlDeck
  routes.py           the pages, decks.json and win_rates.json
  cli.py              flask seed, flask sync, flask crawl, flask export
  _headers            security headers for Netlify
  services/
    royale_client.py  Clash Royale API client
    sync.py, seed.py  filling the database
    crawl.py          counting ranked battles per deck
    deck_store.py     saving cards and decks
    site_data.py      what goes into decks.json
    win_rate_data.py  what goes into win_rates.json
    export.py         saving the site to dist/
  static/js/
    deck_search.js    the search itself
    win_rates.js      calculating and sorting by win and usage rate
    card_lookup.js    matching typed names to cards
    card_filter.js    choosing cards to search for or leave out
    card_picker.js    choosing the card for a war deck slot
    deck_link.js      reading and creating deck links
    tower_troops.js   the tower troop filter and icon
    search_url.js     the chosen cards in the address of the search page
    war_deck_store.js keeping the war decks in the browser
    deck_view.js      drawing decks, including which slot shows which form
    *_page.js         one per page
  templates/
data/                 snapshot used by flask seed
migrations/           database migrations
tests/                Python tests, and JavaScript tests in tests/js/
```

To change the database, edit `royale/models.py`, run
`flask db migrate -m "what changed"`, review the generated file and run
`flask db upgrade`.
