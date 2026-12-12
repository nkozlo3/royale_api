import assert from "node:assert/strict";
import test from "node:test";

import { cardPictureUrl } from "../../royale/static/js/deck_view.js";
import { readSearchUrl, searchUrl } from "../../royale/static/js/search_url.js";
import {
  cardUsage,
  findRatedDecks,
  likelyRange,
  separateDecks,
  usageRate,
  winRate,
} from "../../royale/static/js/win_rates.js";

const NAMES = ["Hog Rider", "Prince", "Princess"];
const cards = new Map(NAMES.map((name, i) => [i + 1, { id: i + 1, name, active: true }]));

const LUCKY = { card_ids: [1, 2], games: 100, wins: 65 };
const PROVEN = { card_ids: [1, 3], games: 2000, wins: 1200 };
const POPULAR = { card_ids: [2, 3], games: 5000, wins: 2400 };
const data = { cards, decks: [POPULAR, PROVEN, LUCKY] };

test("rates", () => {
  assert.equal(winRate(LUCKY), 0.65);
  assert.equal(usageRate({ games: 50 }, 100), 0.25); // 100 battles are 200 decks
});

test("likely range narrows with more games and stays between 0 and 1", () => {
  const rounded = (deck) => likelyRange(deck).map((rate) => Number(rate.toFixed(3)));
  assert.deepEqual(rounded({ games: 100, wins: 50 }), [0.404, 0.596]);
  assert.deepEqual(rounded({ games: 10000, wins: 5000 }), [0.49, 0.51]);
  const [low, high] = likelyRange({ games: 10, wins: 10 });
  assert.ok(low > 0.7 && high <= 1);
});

test("adjusted win rate favors decks with more games", () => {
  assert.deepEqual(findRatedDecks(data, {}, "adjusted"), [PROVEN, LUCKY, POPULAR]);
});

test("pure win rate ignores the number of games, except in a tie", () => {
  assert.deepEqual(findRatedDecks(data, {}, "pure"), [LUCKY, PROVEN, POPULAR]);

  const tied = { card_ids: [1, 2], games: 200, wins: 130 };
  const both = { cards, decks: [tied, LUCKY] }; // data has most games first
  assert.deepEqual(findRatedDecks(both, {}, "pure"), [tied, LUCKY]);
});

test("sorts by usage", () => {
  assert.deepEqual(findRatedDecks(data, {}, "usage"), [POPULAR, PROVEN, LUCKY]);
});

test("filters by cards and leaves the data alone", () => {
  assert.deepEqual(findRatedDecks(data, { include: [1] }, "pure"), [LUCKY, PROVEN]);
  assert.deepEqual(findRatedDecks(data, { include: [1], exclude: [2] }, "usage"), [PROVEN]);
  assert.deepEqual(data.decks, [POPULAR, PROVEN, LUCKY]);
});

test("shows the forms a deck really uses instead of guessing from the slot", () => {
  const card = {
    picture_url: "normal",
    evolution_picture_url: "evo",
    hero_picture_url: "hero",
  };
  const shown = (forms) => [0, 1, 2, 3].map((slot) => cardPictureUrl(card, slot, forms));
  assert.deepEqual(shown(["evolution", "hero", "hero"]), ["evo", "hero", "hero", "normal"]);
  assert.deepEqual(shown(["evolution", null, "evolution"]), ["evo", "normal", "evo", "normal"]);
  assert.deepEqual(shown(undefined), ["evo", "hero", "evo", "normal"]);
});

test("card usage is the share of games, most used first", () => {
  const usage = cardUsage([
    { card_ids: [1, 2], games: 100 },
    { card_ids: [2, 3], games: 300 },
  ]);
  assert.deepEqual(usage, [
    { id: 2, share: 1 },
    { id: 3, share: 0.75 },
    { id: 1, share: 0.25 },
  ]);
});

test("separate decks share no cards", () => {
  const [a, b, c, d] = [[1, 2], [2, 3], [3, 4], [5, 6]].map((card_ids) => ({ card_ids }));
  assert.deepEqual(separateDecks([a, b, c, d], 4), [a, c, d]);
  assert.deepEqual(separateDecks([a, b, c, d], 2), [a, c]);
});

test("the address of the search page keeps the chosen cards", () => {
  assert.equal(searchUrl({ include: [], exclude: [] }), "/search/");
  const selection = { include: [1, 2], exclude: [3] };
  assert.equal(searchUrl(selection), "/search/?with=1-2&without=3");
  assert.deepEqual(readSearchUrl("?with=1-2&without=3"), selection);
  assert.deepEqual(readSearchUrl(""), { include: [], exclude: [] });
});
