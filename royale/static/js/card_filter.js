import { findCard, matchCards } from "./card_lookup.js";
import { cardImage } from "./deck_view.js";

function element(tag, className, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function smallPicture(card) {
  const image = cardImage(card);
  image.alt = image.title = ""; // the name is next to it
  return image;
}

/**
 * Wire up _card_filter.html inside `form`: a text box that suggests cards, and a
 * chip for every chosen card. `onChange` is called when the choice changes.
 *
 * Typing also understands commas, and ! in front of a card to leave it out.
 *
 * Returns these functions, which don't call `onChange`:
 *   selection()   the chosen cards as { include, exclude }, with card ids
 *   select(...)   choose these cards instead; ids that don't exist are ignored
 *   addTyped()    add what is still in the text box; false if it is not a card
 */
export function createCardFilter(form, cards, onChange) {
  const root = form.querySelector(".card-filter");
  const input = root.querySelector("input");
  const list = root.querySelector(".card-options");
  const note = root.querySelector(".card-filter-note");
  const chips = form.querySelector(".chips");

  const chosen = new Map(); // card id -> true if decks must not contain it
  let options = []; // the suggested cards
  let active = -1; // index of the highlighted one

  /** "!fireball" -> { name: "fireball", exclude: true } */
  const parse = (text) => ({
    name: text.trim().replace(/^!\s*/, ""),
    exclude: text.trim().startsWith("!"),
  });

  function showNote(text) {
    note.textContent = text;
    note.hidden = !text;
  }

  // --- Suggestions ---

  function setActive(index) {
    list.children[active]?.setAttribute("aria-selected", "false");
    active = index;
    const option = list.children[active];
    option?.setAttribute("aria-selected", "true");
    option?.scrollIntoView({ block: "nearest" });
    if (option) input.setAttribute("aria-activedescendant", option.id);
    else input.removeAttribute("aria-activedescendant");
  }

  function close() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    setActive(-1);
  }

  function open() {
    const { name, exclude } = parse(input.value);
    options = matchCards(name, cards).filter((card) => !chosen.has(card.id));
    active = -1;
    list.replaceChildren(...options.map((card) => createOption(card, exclude)));
    list.scrollTop = 0;
    list.hidden = !options.length;
    input.setAttribute("aria-expanded", String(!list.hidden));
    setActive(name && options.length ? 0 : -1);
    showNote(name && !options.length ? `No other card matches "${name}".` : "");
  }

  function createOption(card, exclude) {
    const option = element("li", "card-option");
    option.id = `card-option-${card.id}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.setAttribute("aria-label", exclude ? `Leave out ${card.name}` : card.name);
    option.append(smallPicture(card), element("span", "", card.name));
    option.addEventListener("click", () => choose(card, exclude));
    if (exclude) {
      option.append(element("small", "", "Leave out"));
    } else {
      // A shortcut for mouse and touch. With a keyboard, type ! or use the chip.
      const leaveOut = element("button", "leave-out", "Leave out");
      leaveOut.type = "button";
      leaveOut.tabIndex = -1;
      leaveOut.addEventListener("click", (event) => {
        event.stopPropagation();
        choose(card, true);
      });
      option.append(leaveOut);
    }
    return option;
  }

  function choose(card, exclude) {
    chosen.set(card.id, exclude);
    input.value = "";
    changed();
  }

  // --- Chips ---

  function createChip(id, exclude) {
    const { name } = cards.get(id);
    const chip = element("li", exclude ? "chip without" : "chip");

    const toggle = element("button", "chip-toggle");
    toggle.type = "button";
    toggle.title = exclude ? "Require this card instead" : "Leave this card out instead";
    toggle.setAttribute("aria-label", `${exclude ? "Without" : "With"} ${name}. ${toggle.title}`);
    toggle.append(
      smallPicture(cards.get(id)),
      element("small", "", exclude ? "No" : "With"),
      element("span", "", name)
    );
    toggle.addEventListener("click", () => {
      chosen.set(id, !exclude);
      changed();
      chips.children[[...chosen.keys()].indexOf(id)].firstChild.focus();
    });

    const remove = element("button", "chip-remove", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove ${name}`);
    remove.addEventListener("click", () => {
      const index = [...chosen.keys()].indexOf(id);
      chosen.delete(id);
      changed();
      const next = chips.children[Math.min(index, chosen.size - 1)];
      (next?.lastChild ?? input).focus();
    });

    chip.append(toggle, remove);
    return chip;
  }

  function renderChips() {
    chips.replaceChildren(...[...chosen].map(([id, exclude]) => createChip(id, exclude)));
    chips.hidden = !chosen.size;
    if (chosen.size < 2) return;
    const clear = element("button", "chip-clear", "Clear all");
    clear.type = "button";
    clear.addEventListener("click", () => {
      chosen.clear();
      changed();
      input.focus();
    });
    const item = element("li", "");
    item.append(clear);
    chips.append(item);
  }

  function changed() {
    showNote("");
    renderChips();
    close();
    onChange();
  }

  // --- Typing ---

  /** Add every card in a comma separated text. Returns whether any was found. */
  function addNames(text) {
    const unknown = [];
    let found = false;
    for (const { name, exclude } of text.split(",").map(parse)) {
      if (!name) continue;
      const { card } = findCard(name, cards);
      if (card) {
        chosen.set(card.id, exclude);
        found = true;
      } else {
        unknown.push(`"${name}"`);
      }
    }
    return { found, problem: unknown.length ? `Not a card: ${unknown.join(", ")}.` : "" };
  }

  input.addEventListener("input", (event) => {
    const end = input.value.lastIndexOf(",");
    if (end >= 0) {
      const pasted = event.inputType === "insertFromPaste";
      const { found, problem } = addNames(pasted ? input.value : input.value.slice(0, end));
      input.value = pasted ? "" : input.value.slice(end + 1).trimStart();
      if (found) changed();
      if (input.value) open();
      else close();
      showNote(problem);
      return;
    }
    open();
  });

  input.addEventListener("click", () => {
    if (list.hidden) open();
  });

  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      if (list.hidden) open();
      else setActive((active + step + options.length) % options.length);
    } else if (event.key === "Enter" && !list.hidden && options[active]) {
      event.preventDefault();
      choose(options[active], parse(input.value).exclude);
    } else if (event.key === "Enter" && input.value.trim()) {
      event.preventDefault();
      open(); // suggests something, or says that there is no such card
    } else if (event.key === "Escape" && !list.hidden) {
      event.preventDefault();
      close();
    } else if (event.key === "Backspace" && !input.value && chosen.size) {
      chosen.delete([...chosen.keys()].at(-1));
      changed();
    }
  });

  // Keep the focus in the text box while clicking suggestions.
  list.addEventListener("mousedown", (event) => event.preventDefault());
  root.addEventListener("focusout", (event) => {
    if (!root.contains(event.relatedTarget)) close();
  });

  return {
    selection() {
      const ids = (excluded) => [...chosen].filter(([, e]) => e === excluded).map(([id]) => id);
      return { include: ids(false), exclude: ids(true) };
    },
    select({ include = [], exclude = [] }) {
      chosen.clear();
      for (const id of include) if (cards.has(id)) chosen.set(id, false);
      for (const id of exclude) if (cards.has(id)) chosen.set(id, true);
      renderChips();
    },
    addTyped() {
      if (!input.value.trim()) return true;
      const { found, problem } = addNames(input.value);
      if (found) {
        input.value = "";
        renderChips();
      }
      showNote(problem);
      close();
      return !problem;
    },
  };
}
