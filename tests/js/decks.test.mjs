// Run with: node --test tests/js/*.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { copyDeckUrl, isDeckLink, parseDeckLink } from "../../royale/static/js/deck_link.js";
import { averageElixir, cardPictureUrl, slotName, suitsSlot } from "../../royale/static/js/deck_view.js";

const IDS = [26000004, 26000062, 26000036, 28000009, 26000046, 26000042, 28000008, 26000050];
const LINK =
  "https://link.clashroyale.com/en?clashroyale://copyDeck?deck=26000004;26000062;26000036;" +
  "28000009;26000046;26000042;28000008;26000050&slots=0;0;0;0;0;0;0;0&tt=159000000&ev=833059&id=9UYR0GRP";

test("reads a link shared from the game", () => {
  const expected = { cardIds: IDS, towerTroopId: 159000000 };
  assert.deepEqual(parseDeckLink(LINK), expected);
  assert.deepEqual(parseDeckLink(`Try my deck! ${LINK} :)`), expected);
  assert.deepEqual(parseDeckLink(LINK.replaceAll(";", "%3B")), expected);
});

test("reads the links this site creates", () => {
  const link = copyDeckUrl(IDS, 159000002);
  assert.deepEqual(parseDeckLink(link), { cardIds: IDS, towerTroopId: 159000002 });
});

test("rejects links without eight different cards", () => {
  assert.throws(() => parseDeckLink("clashroyale://copyDeck?deck=1;2;3"), /full deck/);
  assert.throws(() => parseDeckLink("clashroyale://copyDeck?deck=1;1;2;3;4;5;6;7"), /full deck/);
  assert.throws(() => parseDeckLink("clashroyale://copyDeck"), /full deck/);
});

test("card names are not mistaken for links", () => {
  assert.ok(isDeckLink(LINK));
  assert.ok(!isDeckLink("hog rider, !fireball"));
});

test("slots 1 to 3 show evolution, hero, evolution", () => {
  const card = (forms) => ({ picture_url: "normal", ...forms });
  const shown = (c) => [0, 1, 2, 3, 7, undefined].map((slot) => cardPictureUrl(c, slot));
  const evolution = { evolution_picture_url: "evo" };
  const hero = { hero_picture_url: "hero" };

  assert.deepEqual(shown(card({})), Array(6).fill("normal"));
  assert.deepEqual(shown(card(evolution)), ["evo", "normal", "evo", "normal", "normal", "normal"]);
  assert.deepEqual(shown(card(hero)), ["normal", "hero", "hero", "normal", "normal", "normal"]);
  assert.deepEqual(
    shown(card({ ...evolution, ...hero })),
    ["evo", "hero", "evo", "normal", "normal", "normal"]
  );
});

test("the first three slots are for special cards", () => {
  assert.deepEqual([0, 1, 2, 3, 7].map(slotName), [
    "Evolution",
    "Hero",
    "Evolution or Hero",
    "",
    "",
  ]);
  const suited = (card) => [0, 1, 2, 3].map((slot) => suitsSlot(card, slot));
  assert.deepEqual(suited({ evolution_picture_url: "evo" }), [true, false, true, false]);
  assert.deepEqual(suited({ hero_picture_url: "hero" }), [false, true, true, false]);
  assert.deepEqual(suited({ rarity: "champion" }), [false, true, true, false]);
  assert.deepEqual(suited({ rarity: "common" }), [false, false, false, false]);
});

test("average elixir leaves out cards without a fixed cost", () => {
  const costs = { 1: 2, 2: 5, 3: null };
  const cards = new Map(Object.entries(costs).map(([id, elixir]) => [Number(id), { elixir }]));
  assert.equal(averageElixir([1, 2], cards), 3.5);
  assert.equal(averageElixir([1, 2, 3], cards), 3.5);
  assert.equal(averageElixir([3], cards), null);
});
