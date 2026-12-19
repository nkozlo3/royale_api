/** Links that open the deck coach with a deck. The coach is only there when the
 * page says so (see base.html): it is not part of the published site. */
import { element } from "./dom.js";

const DECK_SIZE = 8;

/** Address of the coach page with this deck. `cardIds` may have null for empty slots. */
export function coachUrl(base, cardIds, towerTroopId) {
  const params = new URLSearchParams({ deck: cardIds.map((id) => id ?? "").join("-") });
  if (towerTroopId != null) params.set("tt", towerTroopId);
  return `${base}?${params}`;
}

/**
 * The opposite, from the part of the address that starts with the question mark:
 * { cardIds: a card id or null per slot, towerTroopId }, or null without a deck.
 * Cards that are not in `cards` and repeated cards leave their slot empty.
 */
export function readCoachUrl(query, cards) {
  const params = new URLSearchParams(query);
  if (!params.has("deck")) return null;
  const given = params.get("deck").split("-");
  const seen = new Set();
  const cardIds = Array.from({ length: DECK_SIZE }, (_, slot) => {
    const id = Number(given[slot]);
    if (!cards.has(id) || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
  return { cardIds, towerTroopId: Number(params.get("tt")) || null };
}

/** An "Ask the coach" link for a deck, or null without a coach. */
export function coachLink(cardIds, towerTroopId, text = "Ask coach") {
  const base = document.body.dataset.coach;
  if (!base) return null;
  const link = element("a", "coach-link", text);
  link.href = coachUrl(base, cardIds, towerTroopId);
  link.title = "Ask the coach about this deck";
  return link;
}
