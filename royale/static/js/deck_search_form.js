import { createCardFilter } from "./card_filter.js";
import { searchDecks } from "./deck_search.js";
import { deckLink } from "./deck_view.js";
import { countDecks, createResultsList } from "./results_list.js";

/**
 * Wire up the form in _deck_search_form.html. `excludedIds` is called on every
 * search and returns ids of cards that must not appear in the results.
 */
export function setUpDeckSearch(data, excludedIds = () => []) {
  const form = document.getElementById("deck-search");
  const status = document.getElementById("status");
  const showDecks = createResultsList((deck) => deckLink(deck, data.cards));
  const filter = createCardFilter(form, data.cards, search);

  function search() {
    const { include, exclude } = filter.selection();
    try {
      const decks = searchDecks(data, {
        include,
        exclude: [...exclude, ...excludedIds()],
        popular: form.elements.order.value === "popular",
        limit: Infinity,
      });
      showDecks(decks);
      status.textContent = message(decks, data.updatedAt);
    } catch (error) {
      showDecks([]);
      status.textContent = error.message;
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    filter.addTyped();
    search();
  });
  for (const option of form.elements.order) option.addEventListener("change", search);
  return form;
}

function message(decks, updatedAt) {
  if (!updatedAt) return "There are no decks in the database yet.";
  if (!decks.length) return "No meta deck matches. Try fewer cards.";
  const date = new Date(updatedAt).toLocaleDateString(undefined, { dateStyle: "long" });
  return `${countDecks(decks.length)}, updated ${date}. Select one to open it in the game.`;
}
