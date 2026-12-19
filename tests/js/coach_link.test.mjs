import assert from "node:assert/strict";
import test from "node:test";

import { coachUrl, readCoachUrl } from "../../royale/static/js/coach_link.js";

const cards = new Map([1, 2, 3, 4, 5, 6, 7, 8].map((id) => [id, {}]));
const read = (url) => readCoachUrl(url.slice(url.indexOf("?")), cards);

test("a deck survives the trip through the address, empty slots and all", () => {
  const deck = { cardIds: [3, null, 1, null, null, null, null, 8], towerTroopId: 9 };
  assert.deepEqual(read(coachUrl("/chat/", deck.cardIds, deck.towerTroopId)), deck);
});

test("the tower troop is optional", () => {
  assert.equal(read(coachUrl("/chat/", [1], null)).towerTroopId, null);
});

test("unknown, repeated and surplus cards are left out", () => {
  assert.deepEqual(
    read("/chat/?deck=1-99-1-x-2-3-4-5-6").cardIds,
    [1, null, null, null, 2, 3, 4, 5]
  );
});

test("an address without a deck gives none", () => {
  assert.equal(readCoachUrl("", cards), null);
});
