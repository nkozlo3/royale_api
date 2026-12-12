import assert from "node:assert/strict";
import test from "node:test";

import { matchCards } from "../../royale/static/js/card_lookup.js";
import { searchDecks } from "../../royale/static/js/deck_search.js";

const NAMES = [
  "Hog Rider", "Prince", "Princess", "Dark Prince", "Giant Snowball", "Fireball",
  "Skeletons", "Musketeer", "Cannon", "The Log", "Mini P.E.K.K.A", "Three Musketeers",
];
const cards = new Map(NAMES.map((name, i) => [i + 1, { id: i + 1, name, active: true }]));
cards.set(99, { id: 99, name: "Prince", active: false }); // replaced by card 2

const WITH_PRINCE = { card_ids: [8, 2, 1, 4, 5, 6, 7, 9] };
const WITH_PRINCESS = { card_ids: [1, 3, 4, 5, 6, 7, 8, 9] };
const data = { cards, decks: [WITH_PRINCESS, WITH_PRINCE] };

const search = (query, options) => searchDecks(data, { query, popular: true, ...options });

test("no filter returns every deck once, most popular first", () => {
  assert.deepEqual(search(""), [WITH_PRINCESS, WITH_PRINCE]);
  assert.deepEqual(search("", { limit: 1 }), [WITH_PRINCESS]);
});

test("prince does not match princess, nor the retired card", () => {
  assert.deepEqual(search("Prince"), [WITH_PRINCE]);
  assert.deepEqual(search("princess"), [WITH_PRINCESS]);
});

test("exclude by name and by id", () => {
  assert.deepEqual(search("hog rider, !princess"), [WITH_PRINCE]);
  assert.deepEqual(search("hog rider", { exclude: [2] }), [WITH_PRINCESS]);
  assert.deepEqual(search("", { include: [1, 2] }), [WITH_PRINCE]);
});

test("all required cards must be in the deck", () => {
  assert.deepEqual(search("prince, princess"), []);
});

test("names are forgiving", () => {
  assert.equal(search(" hog-RIDER ,, snowball,! mini pekka").length, 2);
});

test("bad input is explained", () => {
  assert.throws(() => search("musketer"), /did you mean Musketeer/);
  assert.throws(() => search("prin"), /Prince or Princess or Dark Prince/);
  assert.throws(() => search("zzzzzz"), /"zzzzzz" is not a card/);
  assert.throws(() => search("!"), /is not a card/);
  assert.throws(() => search("prince, !prince"), /both required and excluded: Prince/);
  assert.throws(() => search("the log", { include: [1, 2, 3, 4, 5, 6, 7, 8] }), /only holds 8/);
});

test("random search is fair, has no repeats and leaves the data alone", () => {
  const decks = Array.from({ length: 10 }, (_, i) => ({ card_ids: [i] }));
  const original = [...decks];
  const seen = Array(10).fill(0);
  for (let i = 0; i < 5000; i++) {
    const found = searchDecks({ cards, decks }, { limit: 3 });
    assert.equal(new Set(found).size, 3);
    for (const deck of found) seen[deck.card_ids[0]]++;
  }
  assert.deepEqual(decks, original);
  for (const count of seen) assert.ok(count > 1250 && count < 1750, `${seen}`); // expected 1500
});

test("suggests cards while typing, best match first", () => {
  const names = (text) => matchCards(text, cards).map((card) => card.name);
  assert.deepEqual(names("prince"), ["Prince", "Princess", "Dark Prince"]);
  assert.deepEqual(names("mu"), ["Musketeer", "Three Musketeers"]);
  assert.deepEqual(names("pekka"), ["Mini P.E.K.K.A"]);
  assert.deepEqual(names("firebal1"), ["Fireball"]); // misspelled
  assert.deepEqual(names("xyzzy"), []);
  assert.equal(names("").length, NAMES.length); // without the retired card
  assert.ok(matchCards("prince", cards).every((card) => card.active));
});
