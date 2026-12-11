import { DECK_SIZE } from "./deck_search.js";

const DEFAULT_TOWER_TROOP = 159000000; // Tower Princess

/** Link that opens the game with this deck ready to be saved. */
export function copyDeckUrl(cardIds, towerTroopId) {
  return (
    "https://link.clashroyale.com/en/?clashroyale://copyDeck" +
    `?deck=${cardIds.join(";")}&tt=${towerTroopId ?? DEFAULT_TOWER_TROOP}&l=Royals`
  );
}

export const isDeckLink = (text) => /copyDeck/i.test(text);

/**
 * Read a deck link shared from the game, which may be surrounded by other text.
 * Returns { cardIds, towerTroopId } or throws an Error to show to the user.
 */
export function parseDeckLink(text) {
  // Some apps escape the semicolons when sharing.
  const link = text.replace(/%3B/gi, ";").replace(/%3D/gi, "=").replace(/%26/g, "&");
  const cardIds = (link.match(/[?&]deck=([\d;]+)/)?.[1] ?? "")
    .split(";")
    .filter(Boolean)
    .map(Number);
  if (new Set(cardIds).size !== DECK_SIZE || cardIds.length !== DECK_SIZE) {
    throw new Error(`That link does not contain a full deck of ${DECK_SIZE} cards.`);
  }
  const towerTroop = link.match(/[?&]tt=(\d+)/)?.[1];
  return { cardIds, towerTroopId: towerTroop ? Number(towerTroop) : null };
}
