import { createCardFilter } from "./card_filter.js";
import { loadWinRates } from "./data.js";
import { deckLink, withCoachLink } from "./deck_view.js";
import { element, longDate, percent } from "./dom.js";
import { countDecks, createResultsList } from "./results_list.js";
import { setUpTowerFilter, towerIcon } from "./tower_troops.js";
import { EXTRA_WINS, findRatedDecks, likelyRange, usageRate, winRate } from "./win_rates.js";

// Win rates at the two ends of the bar. 50% has to be in the middle.
const BAR_START = 0.2;
const BAR_END = 0.8;

const form = document.getElementById("deck-search");
const status = document.getElementById("status");
const results = document.getElementById("results");
const pureNote = document.getElementById("pure-note");

/** Bar from the lowest to the highest likely win rate, with a mark at the real one. */
function rangeBar(deck) {
  const [low, high] = likelyRange(deck);
  const position = (rate) => {
    const share = (rate - BAR_START) / (BAR_END - BAR_START);
    return `${100 * Math.min(1, Math.max(0, share))}%`;
  };
  const bar = element("div", "range-bar", element("i", "range"), element("i", "rate-mark"));
  bar.style.setProperty("--low", position(low));
  bar.style.setProperty("--high", position(high));
  bar.style.setProperty("--rate", position(winRate(deck)));
  bar.setAttribute("aria-hidden", "true"); // the text below says the same
  const text = `Likely range ${percent(low, 0)} to ${percent(high, 0)}`;
  return element("div", "likely", bar, element("p", "", text));
}

function ratedDeck(deck, rank, data) {
  const usage = percent(usageRate(deck, data.battles), 2);
  const icon = towerIcon(deck, data.towerTroops);
  return element(
    "article",
    "rated-deck",
    element(
      "div",
      "rated-deck-head",
      element("span", "rank", `#${rank}`),
      element("p", "rate", element("b", "", percent(winRate(deck), 1)), " wins"),
      element(
        "p",
        "volume",
        element("span", "", `${deck.games.toLocaleString()} games`),
        " ",
        element("span", "", `${usage} usage`)
      ),
      ...(icon ? [icon] : [])
    ),
    withCoachLink(deckLink(deck, data.cards), deck),
    rangeBar(deck)
  );
}

function explain(data) {
  const values = {
    battles: data.battles.toLocaleString(),
    since: longDate(data.since),
    until: longDate(data.until),
    minGames: data.min_games,
    minPlayers: data.min_players,
    extra: EXTRA_WINS,
  };
  for (const value of document.querySelectorAll("#method [data-value]")) {
    value.textContent = values[value.dataset.value];
  }
  document.getElementById("method").hidden = false;
}

function setUp(data) {
  const showDecks = createResultsList((deck, rank) => ratedDeck(deck, rank, data));
  const filter = createCardFilter(form, data.cards, search);

  const excludedTowers = setUpTowerFilter(
    form.querySelector(".tower-filter"),
    data.towerTroops,
    () => search()
  );

  function search() {
    let decks = [];
    try {
      const wanted = { ...filter.selection(), excludeTowers: excludedTowers() };
      decks = findRatedDecks(data, wanted, form.elements.sort.value);
      status.textContent = decks.length
        ? `${countDecks(decks.length)} from ${data.battles.toLocaleString()} ranked battles. ` +
          "Select one to open it in the game."
        : "No deck with enough games matches. Try fewer cards or more tower troops.";
    } catch (error) {
      status.textContent = error.message;
    }
    pureNote.hidden = form.elements.sort.value !== "pure" || !decks.length;
    showDecks(decks);
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    filter.addTyped();
    search();
  });
  for (const option of form.elements.sort) option.addEventListener("change", search);
  search();
}

try {
  const data = await loadWinRates();
  if (data.battles) {
    setUp(data);
    explain(data);
  } else {
    results.replaceChildren();
    status.textContent = "There are no win rates yet.";
  }
} catch (error) {
  results.replaceChildren();
  status.textContent = error.message;
}
