/** The "Your deck" panel: fill it slot by slot, by card names or with a deck link. */
import { addCardAutocomplete } from "/static/js/card_autocomplete.js";
import { findCard } from "/static/js/card_lookup.js";
import { readCoachUrl } from "/static/js/coach_link.js";
import { createCardPicker } from "/static/js/card_picker.js";
import { loadData } from "/static/js/data.js";
import { isDeckLink, parseDeckLink } from "/static/js/deck_link.js";
import { DECK_SIZE } from "/static/js/deck_search.js";
import { averageElixir, cardImage, slotName } from "/static/js/deck_view.js";
import { element } from "/static/js/dom.js";
import { towerIcon } from "/static/js/tower_troops.js";

const panel = document.getElementById("coach-deck");
const slots = document.getElementById("coach-slots");
const form = document.getElementById("coach-deck-form");
const input = document.getElementById("coach-deck-input");
const status = document.getElementById("coach-deck-status");
const clear = document.getElementById("coach-deck-clear");
const towerSelect = document.getElementById("coach-tower-select");

/**
 * Wire up the panel. Returns a function giving what to send with a question:
 *   deck        a card id or null per slot, or null without any card
 *   towerTroop  id of the tower troop, or null
 */
export function setUpDeckInput() {
  let deck = Array(DECK_SIZE).fill(null);
  const chosen = () => deck.filter((id) => id !== null);

  const towerTroop = () => (towerSelect.value ? Number(towerSelect.value) : null);

  async function start() {
    const { cards, towerTroops } = await loadData();
    for (const { id, name } of towerTroops.values()) towerSelect.append(new Option(name, id));
    document.getElementById("coach-tower").hidden = !towerTroops.size;
    const openPicker = createCardPicker(cards);
    addCardAutocomplete(input, cards);

    function createSlot(id, slot) {
      const card = cards.get(id);
      const purpose = slotName(slot);
      const button = element("button", card ? "slot" : "slot empty");
      button.type = "button";
      button.setAttribute(
        "aria-label",
        `Slot ${slot + 1}${purpose && `, ${purpose}`}: ${card?.name ?? "empty"}`
      );
      if (card) button.append(cardImage(card, slot));
      else if (purpose) button.append(element("small", "", purpose));
      button.addEventListener("click", () =>
        openPicker({
          title: `Your deck, slot ${slot + 1}`,
          slot,
          current: id,
          usedIn: new Map(chosen().map((used) => [used, 1])),
          usedNote: "In your deck",
          onChoose(newId) {
            setDeck(deck.map((old, i) => (i === slot ? newId : old)));
            slots.children[slot].focus();
          },
        })
      );
      return button;
    }

    function setDeck(newDeck) {
      deck = newDeck;
      status.textContent = "";
      slots.replaceChildren(...deck.map(createSlot));
      const size = chosen().length;
      document.getElementById("coach-deck-count").textContent = `${size}/${DECK_SIZE}`;
      const elixir = averageElixir(chosen(), cards);
      document.getElementById("coach-deck-elixir").textContent =
        elixir === null ? "" : `, ${elixir.toFixed(1)} average elixir`;
      clear.disabled = !size && towerTroop() === null;
    }

    function setTowerTroop(id) {
      towerSelect.value = towerTroops.has(id) ? String(id) : "";
      const icon = towerIcon({ tower_troop_id: towerTroop() }, towerTroops);
      document.getElementById("coach-tower-picture").replaceChildren(...(icon ? [icon] : []));
      clear.disabled = !chosen().length && towerTroop() === null;
    }

    /** Replace the deck with the one in a link from the game. */
    function importLink(text) {
      try {
        const { cardIds, towerTroopId } = parseDeckLink(text);
        if (!cardIds.every((id) => cards.has(id))) {
          throw new Error("That deck has a card this site does not know yet.");
        }
        setDeck(cardIds);
        setTowerTroop(towerTroopId);
        input.value = "";
      } catch (error) {
        status.textContent = error.message;
      }
    }

    /** Put comma separated card names into empty slots. */
    function addNames(text) {
      const next = [...deck];
      const problems = [];
      const leftOver = [];
      for (const name of text.split(",").map((part) => part.trim())) {
        if (!name) continue;
        const { card, suggestions } = findCard(name, cards);
        const empty = next.indexOf(null);
        if (card && next.includes(card.id)) {
          problems.push(`${card.name} is already in your deck.`);
        } else if (card && empty >= 0) {
          next[empty] = card.id;
        } else {
          leftOver.push(name);
          const meant = suggestions?.length ? ` Did you mean ${suggestions.join(" or ")}?` : "";
          problems.push(card ? `No room for ${card.name}.` : `"${name}" is not a card.${meant}`);
        }
      }
      setDeck(next);
      input.value = leftOver.join(", ");
      status.textContent = problems.join(" ");
    }

    input.addEventListener("paste", (event) => {
      const text = event.clipboardData.getData("text");
      if (!isDeckLink(text)) return;
      event.preventDefault();
      input.value = text;
      importLink(text);
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (isDeckLink(input.value)) importLink(input.value);
      else addNames(input.value);
    });
    towerSelect.addEventListener("change", () => setTowerTroop(towerTroop()));
    clear.addEventListener("click", () => {
      towerSelect.value = "";
      setTowerTroop(null);
      setDeck(Array(DECK_SIZE).fill(null));
      input.focus();
    });

    // A deck in the address, from an "Ask coach" link on another page.
    const linked = readCoachUrl(location.search, cards);
    setDeck(linked?.cardIds ?? deck);
    if (linked) setTowerTroop(linked.towerTroopId);
    panel.hidden = false;
  }

  // Without the cards the panel stays hidden and questions can still be asked.
  start().catch((error) => console.error("The deck panel could not be set up.", error));

  return () => ({ deck: chosen().length ? deck : null, towerTroop: towerTroop() });
}
