import assert from "node:assert/strict";
import test from "node:test";

import { searchDecks } from "../../royale/static/js/deck_search.js";
import { readSearchUrl, searchUrl } from "../../royale/static/js/search_url.js";

const decks = [
  { card_ids: [1, 2, 3, 4, 5, 6, 7, 8], tower_troop_id: 10 },
  { card_ids: [2, 3, 4, 5, 6, 7, 8, 9], tower_troop_id: 11 },
  { card_ids: [3, 4, 5, 6, 7, 8, 9, 10], tower_troop_id: null },
];
const search = (options) => searchDecks({ cards: new Map(), decks }, { popular: true, ...options });

test("decks can be limited to one tower troop", () => {
  assert.deepEqual(search({ towerTroop: 11 }), [decks[1]]);
  assert.deepEqual(search({ towerTroop: null }), decks);
});

test("the address of the search page keeps the tower troop", () => {
  const url = searchUrl({ towerTroop: 11 });
  assert.equal(url, "/search/?tower=11");
  assert.equal(readSearchUrl(url.slice(url.indexOf("?"))).towerTroop, 11);
  assert.equal(readSearchUrl("").towerTroop, undefined);
});
