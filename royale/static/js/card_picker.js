import { matchCards } from "./card_lookup.js";
import { cardImage, slotName, suitsSlot } from "./deck_view.js";

/**
 * Wire up the #picker dialog in _card_picker.html. Returns a function that opens it:
 *   title      heading of the dialog
 *   slot       slot (0-7) the card is for
 *   current    id of the card that is in it now, or null
 *   usedIn     Map from id to the number of the deck a card is already in
 *   usedNote   optional text for those cards, instead of naming the deck
 *   onChoose   called with the chosen card id, or null to empty the slot
 */
export function createCardPicker(cards) {
  const dialog = document.getElementById("picker");
  const title = document.getElementById("picker-title");
  const input = document.getElementById("picker-search");
  const grid = document.getElementById("picker-cards");
  const clear = document.getElementById("picker-clear");
  const rarityButtons = [...document.querySelectorAll("#rarities button")];

  let request; // the argument of the function below
  let rarity;

  function choose(cardId) {
    dialog.close();
    request.onChoose(cardId);
  }

  function createTile(card) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "card-tile";
    const image = cardImage(card, request.slot);
    image.alt = image.title = ""; // the name is below it
    const name = document.createElement("span");
    name.textContent = card.name;
    tile.append(image, name);
    if (request.usedIn.has(card.id)) {
      tile.disabled = true;
      const note = document.createElement("small");
      note.textContent =
        card.id === request.current
          ? "This slot"
          : (request.usedNote ?? `In deck ${request.usedIn.get(card.id)}`);
      tile.append(note);
    }
    tile.addEventListener("click", () => choose(card.id));
    return tile;
  }

  function heading(text) {
    const element = document.createElement("h3");
    element.textContent = text;
    return element;
  }

  function render() {
    for (const button of rarityButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.rarity === rarity));
    }
    const found = matchCards(input.value.trim(), cards).filter(
      (card) => rarity === "all" || card.rarity === rarity
    );
    const name = slotName(request.slot);
    const suited = found.filter((card) => suitsSlot(card, request.slot));
    const others = found.filter((card) => !suited.includes(card));

    grid.replaceChildren();
    if (!found.length) grid.append(heading("No card matches."));
    if (input.value.trim() || !name) {
      grid.append(...found.map(createTile)); // best match first
    } else {
      if (suited.length) grid.append(heading(`For this slot: ${name}`), ...suited.map(createTile));
      if (others.length) grid.append(heading("Other cards"), ...others.map(createTile));
    }
    grid.scrollTop = 0;
  }

  input.addEventListener("input", render);
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    if (input.value.trim()) grid.querySelector("button:enabled")?.click();
  });
  for (const button of rarityButtons) {
    button.addEventListener("click", () => {
      rarity = button.dataset.rarity;
      render();
    });
  }
  clear.addEventListener("click", () => choose(null));
  document.getElementById("picker-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close(); // the area around it
  });

  return (newRequest) => {
    request = newRequest;
    rarity = "all";
    input.value = "";
    title.textContent = request.title;
    clear.hidden = request.current === null;
    dialog.showModal();
    render();
    // On a touch screen, focusing the text box would cover the cards with a keyboard.
    (matchMedia("(pointer: coarse)").matches ? title : input).focus();
  };
}
