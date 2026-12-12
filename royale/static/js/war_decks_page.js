import { addCardAutocomplete } from "./card_autocomplete.js";
import { createCardPicker } from "./card_picker.js";
import { loadData } from "./data.js";
import { copyDeckUrl, isDeckLink, parseDeckLink } from "./deck_link.js";
import { DECK_SIZE, searchDecks } from "./deck_search.js";
import { setUpDeckSearch } from "./deck_search_form.js";
import { cardImage, deckLink, slotName } from "./deck_view.js";

const DECK_COUNT = 4;
const STORAGE_KEY = "warDecks";
const TOAST_MS = 10_000;

const container = document.getElementById("war-decks");
const toast = document.getElementById("toast");

let data; // see data.js
let cards; // data.cards
// The war decks: [{ cardIds: [id or null, x8], towerTroopId }, x4]. A deck is
// replaced and never modified, so that undoing only takes the previous array.
let decks;
let views; // one { render, focusSlot } per deck
let suggestions; // see setUpDeckSearch
let openPicker; // see createCardPicker

// --- State ---

const emptyDeck = () => ({ cardIds: Array(DECK_SIZE).fill(null), towerTroopId: null });

function loadDecks() {
  let saved = [];
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? [];
  } catch {
    // Unreadable or blocked storage: start with empty decks.
  }
  return Array.from({ length: DECK_COUNT }, (_, i) => {
    const deck = emptyDeck();
    deck.towerTroopId = saved[i]?.towerTroopId ?? null;
    deck.cardIds = deck.cardIds.map((_, slot) => {
      const id = saved[i]?.cardIds?.[slot];
      return cards.has(id) ? id : null;
    });
    return deck;
  });
}

function saveDecks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(decks));
  } catch {
    // The page still works, the decks just won't be remembered.
  }
}

const cardsIn = (deck) => deck.cardIds.filter((id) => id !== null);
const usedCards = (except) => decks.filter((d) => d !== except).flatMap(cardsIn);

function setDecks(newDecks) {
  decks = newDecks;
  saveDecks();
  for (const view of views) view.render();
  suggestions.refresh();
}

/** Replace a deck. With a `message`, show it and offer to undo the change. */
function changeDeck(index, deck, message) {
  const previous = decks;
  setDecks(decks.map((d, i) => (i === index ? deck : d)));
  if (message) showToast(message, () => setDecks(previous));
  else hideToast();
}

const metaDeck = (deck) => ({ cardIds: deck.card_ids, towerTroopId: deck.tower_troop_id });

/** Turn a shared deck link into a deck for slot `index`, or throw an Error. */
function deckFromLink(text, index) {
  const deck = parseDeckLink(text);
  if (!deck.cardIds.every((id) => cards.has(id))) {
    throw new Error("That deck has a card this site does not know yet.");
  }
  const used = new Set(usedCards(decks[index]));
  const repeated = deck.cardIds.filter((id) => used.has(id));
  if (repeated.length) {
    const names = repeated.map((id) => cards.get(id).name).join(", ");
    throw new Error(`Already used in another war deck: ${names}.`);
  }
  return deck;
}

// --- Message with an undo button ---

let toastTimer;
let undo;

function hideToast() {
  clearTimeout(toastTimer);
  toast.hidden = true;
}

function showToast(message, onUndo) {
  hideToast();
  undo = onUndo;
  toast.hidden = false;
  toast.querySelector("p").textContent = message;
  toastTimer = setTimeout(hideToast, TOAST_MS);
}

toast.querySelector("button").addEventListener("click", () => {
  hideToast();
  undo();
});

// --- Decks ---

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

function makeButton(text, className, onClick) {
  const button = element("button", className, text);
  button.type = "button";
  if (onClick) button.addEventListener("click", onClick);
  return button;
}

function createSlot(index, slot) {
  const card = cards.get(decks[index].cardIds[slot]);
  const purpose = slotName(slot);
  const button = makeButton("", card ? "slot" : "slot empty", () =>
    openPicker({
      title: `Deck ${index + 1}, slot ${slot + 1}`,
      slot,
      current: card?.id ?? null,
      usedIn: new Map(decks.flatMap((deck, i) => cardsIn(deck).map((id) => [id, i + 1]))),
      onChoose(id) {
        const deck = decks[index];
        const cardIds = deck.cardIds.map((old, i) => (i === slot ? id : old));
        changeDeck(index, { ...deck, cardIds });
        views[index].focusSlot(slot);
      },
    })
  );
  button.setAttribute(
    "aria-label",
    `Slot ${slot + 1}${purpose && `, ${purpose}`}: ${card?.name ?? "empty"}`
  );
  if (card) button.append(cardImage(card, slot));
  else if (purpose) button.append(element("small", "", purpose));
  return button;
}

function createDeckView(index) {
  const number = index + 1;
  const count = element("span", "war-deck-count");
  const slots = element("div", "deck");

  const input = element("input", "card-input small");
  input.autocomplete = "off";
  input.placeholder = "Card names or a deck link";
  input.setAttribute("aria-label", `Card names or a deck link for deck ${number}`);

  const status = element("p", "war-deck-status");
  status.setAttribute("role", "status");

  const fill = makeButton("Fill Deck", "button small");
  fill.type = "submit";
  const copy = makeButton("Copy Deck", "button small", () => {
    const { cardIds, towerTroopId } = decks[index];
    window.open(copyDeckUrl(cardIds, towerTroopId), "_blank", "noopener");
  });
  copy.title = "Open in Clash Royale";
  const clear = makeButton("Clear", "button small quiet", () =>
    changeDeck(index, emptyDeck(), `Deck ${number} cleared.`)
  );
  clear.setAttribute("aria-label", `Clear deck ${number}`);

  const root = element(
    "form",
    "war-deck",
    element("div", "war-deck-head", element("h2", "", `Deck ${number}`), count, clear),
    slots,
    input,
    element("div", "war-deck-actions", fill, copy),
    status
  );
  container.append(root);
  addCardAutocomplete(input, cards);

  function importLink(text) {
    try {
      changeDeck(index, deckFromLink(text, index), `Deck ${number} imported.`);
      input.value = "";
    } catch (error) {
      status.textContent = error.message;
    }
  }

  input.addEventListener("paste", (event) => {
    const text = event.clipboardData.getData("text");
    if (!isDeckLink(text)) return;
    event.preventDefault();
    input.value = text;
    importLink(text);
  });

  root.addEventListener("submit", (event) => {
    event.preventDefault();
    if (isDeckLink(input.value)) {
      importLink(input.value);
      return;
    }
    const deck = decks[index];
    status.textContent = "";
    try {
      const [found] = searchDecks(data, {
        query: input.value,
        include: cardsIn(deck),
        exclude: usedCards(deck),
        limit: 1,
      });
      if (found) changeDeck(index, metaDeck(found), `Deck ${number} filled.`);
      else status.textContent = "No meta deck fits these cards and your other decks.";
    } catch (error) {
      status.textContent = error.message;
    }
  });

  function render() {
    const { cardIds } = decks[index];
    const size = cardsIn(decks[index]).length;
    const full = size === DECK_SIZE;
    slots.replaceChildren(...cardIds.map((_, slot) => createSlot(index, slot)));
    count.textContent = `${size}/${DECK_SIZE}`;
    // Highlight the next step.
    fill.classList.toggle("primary", !full);
    copy.classList.toggle("primary", full);
    copy.disabled = !full;
    clear.disabled = !size;
    status.textContent = "";
  }

  return { render, focusSlot: (slot) => slots.children[slot].focus() };
}

// --- Suggestions ---

/** A meta deck with buttons to make it one of the war decks. */
function suggestedDeck(deck) {
  const buttons = decks.map((current, index) => {
    const number = index + 1;
    const used = cardsIn(current).length > 0;
    const button = makeButton(number, used ? "use-deck" : "use-deck free", () => {
      changeDeck(index, metaDeck(deck), `Deck ${number} ${used ? "replaced" : "filled"}.`);
      // The button is gone now. Continue from the top of the new suggestions.
      document.getElementById("status").focus({ preventScroll: true });
    });
    button.title = used ? `Replace deck ${number}` : `Use as deck ${number}`;
    button.setAttribute("aria-label", button.title);
    return button;
  });
  return element(
    "article",
    "suggested-deck",
    deckLink(deck, cards),
    element("div", "use-decks", element("span", "", "Use as deck"), ...buttons)
  );
}

// --- Start ---

try {
  data = await loadData();
  cards = data.cards;
  decks = loadDecks();
  openPicker = createCardPicker(cards);
  container.replaceChildren();
  views = decks.map((_, index) => createDeckView(index));
  for (const view of views) view.render();
  suggestions = setUpDeckSearch(data, {
    usedIds: () => usedCards(),
    createItem: suggestedDeck,
  });
} catch (error) {
  container.replaceChildren();
  document.getElementById("results").replaceChildren();
  document.getElementById("status").textContent = error.message;
}
