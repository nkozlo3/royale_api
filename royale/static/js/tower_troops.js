/** The tower troop filter of the deck searches, and the icon on their results. */
import { element } from "./dom.js";

/** What the closed filter says, given all tower troops and the excluded ids. */
export function towerSummary(towerTroops, excluded) {
  const shown = [...towerTroops.values()].filter(({ id }) => !excluded.includes(id));
  const hidden = [...towerTroops.values()].filter(({ id }) => excluded.includes(id));
  if (!hidden.length) return "All tower troops";
  if (!shown.length) return "No tower troops";
  if (shown.length === 1) return `Only ${shown[0].name}`;
  if (hidden.length === 1) return `No ${hidden[0].name}`;
  return `${shown.length} tower troops`;
}

/**
 * Fill _tower_filter.html: a checkbox per tower troop, unticked to leave its decks
 * out. Returns a function giving the ids of the excluded tower troops.
 */
export function setUpTowerFilter(root, towerTroops, onChange, initial = []) {
  const summary = root.querySelector("summary");
  const list = root.querySelector("ul");

  const boxes = [...towerTroops.values()].map(({ id, name }) => {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = id;
    box.checked = !initial.includes(id);
    const only = element("button", "tower-only", "Only");
    only.type = "button";
    only.setAttribute("aria-label", `Only ${name}`);
    only.addEventListener("click", () => {
      for (const other of boxes) other.checked = other === box;
      changed();
    });
    list.append(element("li", "", element("label", "", box, name), only));
    return box;
  });

  const excluded = () => boxes.filter((box) => !box.checked).map((box) => Number(box.value));
  const showSummary = () => (summary.textContent = towerSummary(towerTroops, excluded()));
  function changed() {
    showSummary();
    onChange();
  }

  list.addEventListener("change", changed);
  root.querySelector(".tower-all").addEventListener("click", () => {
    for (const box of boxes) box.checked = true;
    changed();
  });
  // Close it like a menu.
  document.addEventListener("click", (event) => {
    if (!root.contains(event.target)) root.open = false;
  });
  root.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !root.open) return;
    root.open = false;
    summary.focus();
  });

  showSummary();
  root.hidden = !boxes.length;
  return excluded;
}

/** Small picture of the tower troop of a deck, or null if it is not known. */
export function towerIcon(deck, towerTroops) {
  const troop = towerTroops.get(deck.tower_troop_id);
  if (!troop) return null;
  const image = document.createElement("img");
  image.className = "tower-troop";
  image.src = troop.picture_url;
  image.alt = image.title = `Tower troop: ${troop.name}`;
  image.loading = "lazy";
  return image;
}
