import { addCardAutocomplete } from "./card_autocomplete.js";
import { loadData } from "./data.js";
import { copyDeckUrl, isDeckLink, parseDeckLink } from "./deck_link.js";
import { DECK_SIZE, searchDecks } from "./deck_search.js";
import { setUpDeckSearch } from "./deck_search_form.js";
import { cardImage } from "./deck_view.js";

const DECK_COUNT = 4;
const STORAGE_KEY = "warDecks";

const builder = document.getElementById("builder");
const picker = document.getElementById("picker");
const pickerCards = document.getElementById("picker-cards");

let data; // see data.js
let cards; // data.cards
let decks; // the war decks: [{ cardIds: [id or null, x8], towerTroopId }, x4]
let views; // one { render } per deck
let editing = null; // { deck, slot } while the picker is open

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

// --- Decks ---

function makeButton(text, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button small";
  button.textContent = text;
  button.addEventListener("click", onClick);
  return button;
}

function createDeckView(index) {
  const root = document.createElement("form");
  root.className = "war-deck";

  const input = document.createElement("input");
  input.className = "card-input small";
  input.autocomplete = "off";
  input.placeholder = "Card names or a deck link";
  input.setAttribute("aria-label", `Card names or a deck link for deck ${index + 1}`);

  const slots = document.createElement("div");
  slots.className = "deck";
  const status = document.createElement("p");
  status.setAttribute("role", "status");

  const fill = makeButton("Fill Deck", null);
  fill.type = "submit";
  const copy = makeButton("Copy Deck", () => {
    const { cardIds, towerTroopId } = decks[index];
    window.open(copyDeckUrl(cardIds, towerTroopId), "_blank", "noopener");
  });
  const clear = makeButton("Clear Deck", () => {
    decks[index] = emptyDeck();
    saveDecks();
    render();
  });

  root.append(input, slots, fill, copy, clear, status);
  document.getElementById("war-decks").append(root);
  addCardAutocomplete(input, cards);

  function importLink(text) {
    try {
      decks[index] = deckFromLink(text, index);
      saveDecks();
      render();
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
      if (found) {
        // Copied, because editing a slot changes cardIds.
        decks[index] = {
          cardIds: [...found.card_ids],
          towerTroopId: found.tower_troop_id,
        };
        saveDecks();
        render();
      } else {
        status.textContent = "No meta deck fits these cards and your other decks.";
      }
    } catch (error) {
      status.textContent = error.message;
    }
  });

  function render() {
    const { cardIds } = decks[index];
    slots.replaceChildren(
      ...cardIds.map((id, slot) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "slot";
        const image = cardImage(cards.get(id), slot);
        if (id === null) image.alt = image.title = `Empty slot ${slot + 1}`;
        button.append(image);
        button.addEventListener("click", () => openPicker(index, slot));
        return button;
      })
    );
    copy.disabled = cardIds.includes(null);
    status.textContent = "";
  }
  render();
  return { render };
}

// --- Card picker ---

function openPicker(deck, slot) {
  editing = { deck, slot };
  builder.hidden = true;
  picker.hidden = false;
  showRarity("common");
}

function closePicker() {
  editing = null;
  picker.hidden = true;
  builder.hidden = false;
}

function setEditedSlot(cardId) {
  decks[editing.deck].cardIds[editing.slot] = cardId;
  saveDecks();
  views[editing.deck].render();
  closePicker();
}

function showRarity(rarity) {
  for (const button of document.querySelectorAll("#rarities button")) {
    button.setAttribute("aria-pressed", button.dataset.rarity === rarity);
  }
  const used = new Set(usedCards());
  pickerCards.replaceChildren(
    ...[...cards.values()]
      .filter((card) => card.active && card.rarity === rarity)
      .map((card) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "slot";
        button.disabled = used.has(card.id);
        button.append(cardImage(card, editing.slot));
        button.addEventListener("click", () => setEditedSlot(card.id));
        return button;
      })
  );
}

// --- Start ---

try {
  data = await loadData();
  cards = data.cards;
  decks = loadDecks();
  views = decks.map((_, index) => createDeckView(index));
  setUpDeckSearch(data, () => usedCards());

  for (const button of document.querySelectorAll("#rarities button")) {
    button.addEventListener("click", () => showRarity(button.dataset.rarity));
  }
  document.getElementById("picker-cancel").addEventListener("click", closePicker);
  document.getElementById("picker-clear").addEventListener("click", () => setEditedSlot(null));
} catch (error) {
  document.getElementById("status").textContent = error.message;
}
