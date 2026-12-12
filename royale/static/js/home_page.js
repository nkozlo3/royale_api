import { createCardFilter } from "./card_filter.js";
import { loadWinRates } from "./data.js";
import { DECK_SIZE } from "./deck_search.js";
import { cardImage, deckLink } from "./deck_view.js";
import { element, longDate, percent } from "./dom.js";
import { searchUrl } from "./search_url.js";
import { WAR_DECK_COUNT, cardsIn, loadWarDecks } from "./war_deck_store.js";
import { cardUsage, findRatedDecks, separateDecks, winRate } from "./win_rates.js";

const TOP_DECKS = 5;
const TOP_CARDS = 10;

function setUpStart(cards) {
  const form = document.getElementById("start");
  // Choosing cards does nothing yet, so that several can be combined first.
  const filter = createCardFilter(form, cards, () => {});
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (filter.addTyped()) location.assign(searchUrl(filter.selection()));
  });
}

function topDeck(deck, rank, cards) {
  return element(
    "li",
    "top-deck",
    element("span", "rank", `#${rank}`),
    deckLink(deck, cards),
    element(
      "p",
      "rate",
      element("b", "", percent(winRate(deck), 1)),
      element("small", "", `${deck.games.toLocaleString()} games`)
    )
  );
}

function topCard({ id, share }, cards) {
  const card = cards.get(id);
  const image = cardImage(card);
  image.alt = image.title = ""; // the name is below it
  const link = element(
    "a",
    "card-tile",
    image,
    element("span", "", card.name),
    element("small", "", percent(share, 0))
  );
  link.href = searchUrl({ include: [id] });
  return element("li", "top-card", link);
}

function miniDeck({ cardIds, forms }, cards) {
  return element(
    "div",
    "mini-deck",
    ...cardIds.map((id, slot) =>
      id === null ? element("span", "mini-slot") : cardImage(cards.get(id), slot, forms)
    )
  );
}

function showWarDecks(data, best) {
  const saved = loadWarDecks(data.cards);
  const chosen = saved.flatMap(cardsIn).length;
  const example = separateDecks(best, WAR_DECK_COUNT).map(({ card_ids, forms }) => ({
    cardIds: card_ids,
    forms,
  }));
  const decks = chosen ? saved : example;
  document
    .getElementById("war-preview-decks")
    .replaceChildren(...decks.map((deck) => miniDeck(deck, data.cards)));
  document.getElementById("war-caption").textContent = chosen
    ? `Your decks: ${chosen} of ${WAR_DECK_COUNT * DECK_SIZE} cards chosen`
    : "Example: decks with high win rates that share no cards";
  if (chosen) document.getElementById("war-link").textContent = "Continue Your War Decks";
}

function hideLiveParts() {
  for (const part of document.querySelectorAll("[data-live]")) part.hidden = true;
}

try {
  const data = await loadWinRates();
  setUpStart(data.cards);
  if (data.decks.length) {
    const best = findRatedDecks(data, {}, "adjusted");
    document
      .getElementById("top-decks")
      .replaceChildren(
        ...best.slice(0, TOP_DECKS).map((deck, i) => topDeck(deck, i + 1, data.cards))
      );
    document.getElementById("source").textContent =
      `From ${data.battles.toLocaleString()} ranked battles up to ${longDate(data.until)}. ` +
      "The order favors decks with more games. Select a deck to open it in the game.";
    document
      .getElementById("top-cards")
      .replaceChildren(
        ...cardUsage(data.decks).slice(0, TOP_CARDS).map((usage) => topCard(usage, data.cards))
      );
    showWarDecks(data, best);
  } else {
    hideLiveParts();
  }
} catch {
  hideLiveParts(); // the links still work
}
