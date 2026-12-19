/** The tower troop filter of the deck searches, and the icon on their results. */

/**
 * Fill the select in _tower_select.html. Returns a function giving the chosen id,
 * or null for any tower troop.
 */
export function setUpTowerSelect(select, towerTroops, onChange, initial = null) {
  for (const { id, name } of towerTroops.values()) select.append(new Option(name, id));
  if (towerTroops.has(initial)) select.value = String(initial);
  select.hidden = !towerTroops.size;
  select.addEventListener("change", onChange);
  return () => (select.value ? Number(select.value) : null);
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
