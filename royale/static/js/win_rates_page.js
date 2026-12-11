import { addCardAutocomplete } from "./card_autocomplete.js";
import { loadWinRates } from "./data.js";
import { deckLink } from "./deck_view.js";
import { EXTRA_WINS, findRatedDecks, usageRate, winRate } from "./win_rates.js";

const PAGE_SIZE = 30;

const form = document.getElementById("deck-search");
const status = document.getElementById("status");
const results = document.getElementById("results");
const more = document.getElementById("more");
const pureNote = document.getElementById("pure-note");

const percent = (value, digits) =>
  value.toLocaleString(undefined, {
    style: "percent",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
const date = (value) => new Date(value).toLocaleDateString(undefined, { dateStyle: "long" });

function ratedDeck(deck, data) {
  const root = document.createElement("div");
  root.className = "rated-deck";
  const stats = document.createElement("p");
  const rate = document.createElement("b");
  rate.textContent = `${percent(winRate(deck), 1)} wins`;
  const usage = percent(usageRate(deck, data.battles), 2);
  stats.append(rate, ` · ${usage} usage · ${deck.games.toLocaleString()} games`);
  root.append(deckLink(deck, data.cards), stats);
  return root;
}

function explain(data) {
  const values = {
    battles: data.battles.toLocaleString(),
    since: date(data.since),
    until: date(data.until),
    minGames: data.min_games,
    minPlayers: data.min_players,
    extra: EXTRA_WINS,
  };
  for (const element of document.querySelectorAll("#method [data-value]")) {
    element.textContent = values[element.dataset.value];
  }
  document.getElementById("method").hidden = false;
}

function setUp(data) {
  let remaining = [];

  function showMore() {
    const next = remaining.splice(0, PAGE_SIZE);
    results.append(...next.map((deck) => ratedDeck(deck, data)));
    more.hidden = !remaining.length;
  }

  function search() {
    results.replaceChildren();
    remaining = [];
    try {
      remaining = findRatedDecks(data, form.elements.q.value, form.elements.sort.value);
      status.textContent = remaining.length
        ? `${remaining.length} decks. Click one to open it in the game.`
        : "No deck with enough games matches. Try fewer cards.";
    } catch (error) {
      status.textContent = error.message;
    }
    pureNote.hidden = form.elements.sort.value !== "pure" || !remaining.length;
    showMore();
  }

  addCardAutocomplete(form.elements.q, data.cards);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    search();
  });
  for (const option of form.elements.sort) option.addEventListener("change", search);
  more.addEventListener("click", showMore);
  search();
}

try {
  const data = await loadWinRates();
  if (data.battles) {
    setUp(data);
    explain(data);
  } else {
    status.textContent = "There are no win rates yet.";
  }
} catch (error) {
  status.textContent = error.message;
}
