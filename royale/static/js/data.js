async function load(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("The decks could not be loaded. Please try again later.");
  }
  const data = await response.json();
  const byId = (items) => new Map(items.map((item) => [item.id, item]));
  return { ...data, cards: byId(data.cards), towerTroops: byId(data.tower_troops) };
}

/**
 * Load everything the deck search and war deck pages need:
 *   cards      Map from card id to card
 *   decks      current meta decks, most popular first
 *   updatedAt  when the newest deck was seen, or null without decks
 *   towerTroops  Map from id to tower troop
 */
export async function loadData() {
  const { cards, decks, updated_at, towerTroops } = await load("/decks.json");
  return { cards, decks, towerTroops, updatedAt: updated_at };
}

/** Load the decks with win rates. See win_rate_data.py for what is in it. */
export const loadWinRates = () => load("/win_rates.json");
