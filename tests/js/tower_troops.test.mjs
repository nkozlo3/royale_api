import assert from "node:assert/strict";
import test from "node:test";

import { searchDecks } from "../../royale/static/js/deck_search.js";
import { readSearchUrl, searchUrl } from "../../royale/static/js/search_url.js";
import { towerSummary } from "../../royale/static/js/tower_troops.js";

const decks = [
  { card_ids: [1, 2, 3, 4, 5, 6, 7, 8], tower_troop_id: 10 },
  { card_ids: [2, 3, 4, 5, 6, 7, 8, 9], tower_troop_id: 11 },
  { card_ids: [3, 4, 5, 6, 7, 8, 9, 10], tower_troop_id: null },
];
const search = (options) => searchDecks({ cards: new Map(), decks }, { popular: true, ...options });

test("decks of excluded tower troops are left out", () => {
  assert.deepEqual(search({ excludeTowers: [] }), decks);
  assert.deepEqual(search({ excludeTowers: [10] }), [decks[1]]); // unknown ones too
  assert.deepEqual(search({ excludeTowers: [12] }), [decks[0], decks[1]]);
  assert.deepEqual(search({ excludeTowers: [10, 11] }), []);
});

test("the address of the search page keeps the excluded tower troops", () => {
  const url = searchUrl({ excludeTowers: [10, 11] });
  assert.equal(url, "/search/?notower=10-11");
  assert.deepEqual(readSearchUrl(url.slice(url.indexOf("?"))).excludeTowers, [10, 11]);
  assert.equal(readSearchUrl("").excludeTowers, undefined);
});

test("the closed filter says what it does", () => {
  const troops = new Map([[1, "A"], [2, "B"], [3, "C"], [4, "D"]].map(([id, name]) => [id, { id, name }]));
  assert.equal(towerSummary(troops, []), "All tower troops");
  assert.equal(towerSummary(troops, [2]), "No B");
  assert.equal(towerSummary(troops, [1, 2]), "2 tower troops");
  assert.equal(towerSummary(troops, [1, 2, 4]), "Only C");
  assert.equal(towerSummary(troops, [1, 2, 3, 4]), "No tower troops");
});
