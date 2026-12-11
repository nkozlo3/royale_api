/**
 * Load everything the site knows:
 *   cards      Map from card id to card
 *   decks      current meta decks, most popular first
 *   updatedAt  when the newest deck was seen, or null without decks
 */
export async function loadData() {
  const response = await fetch("/decks.json");
  if (!response.ok) {
    throw new Error("The decks could not be loaded. Please try again later.");
  }
  const { cards, decks, updated_at } = await response.json();
  return {
    cards: new Map(cards.map((card) => [card.id, card])),
    decks,
    updatedAt: updated_at,
  };
}
