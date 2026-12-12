import { DECK_SIZE } from "./deck_search.js";

// War decks are { cardIds: [id or null, x8], towerTroopId }, kept in the browser.

export const WAR_DECK_COUNT = 4;
const STORAGE_KEY = "warDecks";

export const emptyDeck = () => ({ cardIds: Array(DECK_SIZE).fill(null), towerTroopId: null });

export const cardsIn = (deck) => deck.cardIds.filter((id) => id !== null);

/** The saved war decks, without cards that are not in `cards`. */
export function loadWarDecks(cards) {
  let saved = [];
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? [];
  } catch {
    // Unreadable or blocked storage: start with empty decks.
  }
  return Array.from({ length: WAR_DECK_COUNT }, (_, i) => {
    const deck = emptyDeck();
    deck.towerTroopId = saved[i]?.towerTroopId ?? null;
    deck.cardIds = deck.cardIds.map((_, slot) => {
      const id = saved[i]?.cardIds?.[slot];
      return cards.has(id) ? id : null;
    });
    return deck;
  });
}

export function saveWarDecks(decks) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(decks));
  } catch {
    // The page still works, the decks just won't be remembered.
  }
}
