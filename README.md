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
your computer (private)                           Cloudflare (public)
Clash Royale API -> flask sync -> SQLite database
                                    -> flask export -> HTML, JS, decks.json -> visitors
```

The live site is a folder of plain files. Visitors download the list of decks and
their browser does the searching. The database and the API key never leave your
computer, so there is nothing online that a visitor could change.

## Set up your computer

Tested on Python 3.13 and 3.14. Publishing and the JavaScript tests need Node
24 or newer.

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

Run the tests with `python -m pytest` and `npm test`.

## Deck coach

A chat about decks and the game. A Cloudflare Worker (`worker/`) serves the
exported site and answers the chat with a model on Workers AI. It needs Node, a
free Cloudflare account and, once:

```sh
npm install
cp .dev.vars.example .dev.vars   # then fill in SIGNING_KEY
npx wrangler login
```

Then run `npm run dev` and open http://localhost:8787/chat/. It exports the site
first; run `CHAT_ENABLED=1 flask export` again after changing a page. The AI always
runs on Cloudflare and uses the free daily allowance, also from your computer.
`flask run` shows the other pages but cannot answer the chat.

With each question the model gets notes about the cards involved
(`royale/chat/notes/cards.json`), `royale/chat/notes/strategy.md` and, for a full
deck, its recorded win rate. The models on the menu are in `worker/model.ts`.

Against misuse: a Cloudflare Turnstile check for every question, limits of 5 a
minute and 20 a day per visitor and 100 a day for everyone (`wrangler.jsonc`, days
are UTC), strict checks of everything sent, and signed replies.
`node tests/redteam.mjs` sends hostile questions to the running local server so
that you can read how the model answers.

## Going live

1. In the Cloudflare dashboard, add a Turnstile widget for your site's address.
2. Put its site key in `wrangler.jsonc` as `TURNSTILE_SITE_KEY`.
3. `npx wrangler secret put TURNSTILE_SECRET_KEY` (the widget's secret key) and
   `npx wrangler secret put SIGNING_KEY` (any long random text).
4. `./publish.sh`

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
  _headers            security headers for Cloudflare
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
worker/               the chat API: chat.ts (checks), limits.ts, security.ts,
                      knowledge.ts, model.ts
wrangler.jsonc        Cloudflare settings
data/                 snapshot used by flask seed
migrations/           database migrations
tests/                Python tests, and JavaScript tests in tests/js/ and tests/worker/
```

To change the database, edit `royale/models.py`, run
`flask db migrate -m "what changed"`, review the generated file and run
`flask db upgrade`.
