# Clash Royale Deck Creator

A site for finding Clash Royale decks that top players actually use.

- **Find Meta Decks**: search decks by the cards they must or must not contain,
  at random or by popularity, and open one in the game with a click.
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

## Publish the site

### Once

```sh
npx netlify-cli@27 login           # opens your browser
npx netlify-cli@27 sites:create    # choose a team and a name
```

This links the folder to your Netlify project. Do not also connect the GitHub
repository in Netlify: every push would then use up credits.

The name becomes the address, `<name>.netlify.app`. Supercell's
[policy](https://supercell.com/en/fan-content-policy/) does not allow its game
names in a domain, so leave out "Clash Royale".

### Check, then go live

```sh
./publish.sh --preview    # separate test address, free
./publish.sh              # fetch current data (10 minutes) and update the live site
```

Run `./publish.sh` every few days to keep the decks current. If anything fails,
the live site stays as it was.

### Staying on the free plan

Netlify gives 300 credits a month and pauses the site until the next month when
they are used up. Each run of `./publish.sh` costs 15 credits; previews are free.
Publishing every other day uses about 225, every third day about 150. Visitors use
the rest: 20 credits per GB and 2 per 10,000 requests.

### If something goes wrong

- **Sync is refused (403):** your IP address probably changed. Create a new key
  for the address in the error message and put it in `.env`.
- **The new version is broken:** in Netlify, open Deploys, pick an earlier one and
  publish it. This is free.
- **The database is lost:** run `flask db upgrade`, then `./publish.sh`. Only the
  popularity counts start over.

## What `flask sync` does

1. Updates all cards, including which of them have an evolution or hero form.
2. Records the current deck of last season's 1000 best players and of everyone on
   the leaderboards of two countries. Decks seen again count towards popularity.
3. Deletes decks that nobody has used for 30 days.

The numbers and countries are in `royale/config.py`. "Unavailable" players in the
output are accounts the API no longer finds; a couple of hundred is normal.

## What `flask crawl` does

It collects the data for the win rate page and takes about 9 minutes. `publish.sh`
runs it before `flask sync`. To try it without publishing, run `flask db upgrade`
once and then `flask crawl`. Until then, the page has no decks.

1. Reads the battle logs of last season's 1000 best players, then those of their
   ranked opponents, highest league first, until it has read 10,000.
2. Counts games and wins per deck in ranked 1v1 battles since the previous crawl (at
   most 7 days), so that no battle counts twice.
3. Stores only those totals, without players or battles, and deletes totals older
   than 30 days. If it fails or is interrupted, nothing is stored.

The site gets only decks with at least 100 games and 20 players. These numbers are
in `royale/config.py` too.

## Layout

```
publish.sh            crawl, sync, export and upload in one step
wsgi.py               entry point for flask
royale/
  __init__.py         create_app()
  config.py           settings, read from the environment or .env
  models.py           Card, Deck, DeckCard, Crawl, CrawlDeck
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

## Optional: run it on a server instead

`docker compose up -d --build` runs the same site with MySQL and a daily sync at
http://localhost:8080. Set `DB_PASSWORD` and `ROYALE_API_KEY` in `.env` first. The
Netlify site does not use this.
