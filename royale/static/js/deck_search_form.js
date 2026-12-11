import { addCardAutocomplete } from "./card_autocomplete.js";
import { searchDecks } from "./deck_search.js";
import { deckLink } from "./deck_view.js";

/**
 * Wire up the form in _deck_search_form.html. `excludedIds` is called on every
 * search and returns ids of cards that must not appear in the results.
 */
export function setUpDeckSearch(data, excludedIds = () => []) {
  const form = document.getElementById("deck-search");
  const status = document.getElementById("status");
  const results = document.getElementById("results");

  addCardAutocomplete(form.elements.q, data.cards);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const decks = searchDecks(data, {
        query: form.elements.q.value,
        popular: form.elements.popular.checked,
        exclude: excludedIds(),
      });
      results.replaceChildren(...decks.map((deck) => deckLink(deck, data.cards)));
      status.textContent = message(decks, data.updatedAt);
    } catch (error) {
      results.replaceChildren();
      status.textContent = error.message;
    }
  });
  return form;
}

function message(decks, updatedAt) {
  if (!updatedAt) return "There are no decks in the database yet.";
  if (!decks.length) return "No meta deck matches. Try fewer cards.";
  const date = new Date(updatedAt).toLocaleDateString(undefined, { dateStyle: "long" });
  return `Click a deck to open it in the game. Deck data from ${date}.`;
}
