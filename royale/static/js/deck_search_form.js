import { createCardFilter } from "./card_filter.js";
import { searchDecks } from "./deck_search.js";
import { deckLinkWithElixir, withCoachLink } from "./deck_view.js";
import { longDate } from "./dom.js";
import { countDecks, createResultsList } from "./results_list.js";
import { setUpTowerFilter } from "./tower_troops.js";

/**
 * Wire up the form in _deck_search_form.html and show the first decks.
 *   usedIds      called on every search; ids of cards that are in the war decks and
 *                must not appear in the results
 *   createItem   makes the element for a deck
 *   selection    what to start with, { include, exclude, excludeTowers }
 *   onSearch     called with that on every search
 * Returns { refresh }, to call when the used cards have changed.
 */
export function setUpDeckSearch(
  data,
  {
    usedIds = () => [],
    createItem = (deck) =>
      withCoachLink(deckLinkWithElixir(deck, data.cards, data.towerTroops), deck),
    selection = {},
    onSearch = () => {},
  } = {}
) {
  const form = document.getElementById("deck-search");
  const status = document.getElementById("status");
  const shuffleButton = form.querySelector("[type=submit]");
  const showDecks = createResultsList(createItem);
  const filter = createCardFilter(form, data.cards, () => search());
  const excludedTowers = setUpTowerFilter(
    form.querySelector(".tower-filter"),
    data.towerTroops,
    () => search(),
    selection.excludeTowers
  );

  // Shuffled only on request, so that decks keep their place when filters change.
  const shuffle = () => searchDecks(data, { limit: Infinity });
  let shuffled = shuffle();

  function search(options) {
    const { include, exclude } = filter.selection();
    onSearch({ include, exclude, excludeTowers: excludedTowers() });
    const popular = form.elements.order.value === "popular";
    shuffleButton.disabled = popular;
    try {
      const used = new Set(usedIds());
      const conflicts = include.filter((id) => used.has(id));
      if (conflicts.length) {
        const names = conflicts.map((id) => data.cards.get(id).name).join(", ");
        throw new Error(`Already in your war decks: ${names}.`);
      }
      const decks = searchDecks(
        { cards: data.cards, decks: popular ? data.decks : shuffled },
        // `popular` keeps the order of the decks it is given.
        {
          include,
          exclude: [...exclude, ...used],
          excludeTowers: excludedTowers(),
          popular: true,
          limit: Infinity,
        }
      );
      showDecks(decks, options);
      status.textContent = message(decks, data.updatedAt);
    } catch (error) {
      showDecks([]);
      status.textContent = error.message;
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    filter.addTyped();
    shuffled = shuffle();
    search();
  });
  for (const option of form.elements.order) option.addEventListener("change", () => search());
  filter.select(selection);
  search();
  return { refresh: () => search({ keepLength: true }) };
}

function message(decks, updatedAt) {
  if (!updatedAt) return "There are no decks in the database yet.";
  if (!decks.length) return "No meta deck matches. Try fewer cards or more tower troops.";
  return `${countDecks(decks.length)}, updated ${longDate(updatedAt)}. Select one to open it in the game.`;
}
