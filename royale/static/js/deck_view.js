import { copyDeckUrl } from "./deck_link.js";

// Which special form a card takes in each slot of a deck, in order of
// preference. The third slot accepts both; later slots have no special forms.
const SLOT_FORMS = [["evolution"], ["hero"], ["evolution", "hero"]];

const FORM_NAMES = { evolution: "Evolution", hero: "Hero" };

/** What a slot (0-7) is for, like "Evolution or Hero", or "" if for any card. */
export const slotName = (slot) =>
  (SLOT_FORMS[slot] ?? []).map((form) => FORM_NAMES[form]).join(" or ");

/** Whether a card makes use of a special slot. Champions go where heroes go. */
export const suitsSlot = (card, slot) =>
  (SLOT_FORMS[slot] ?? []).some(
    (form) => card[`${form}_picture_url`] || (form === "hero" && card.rarity === "champion")
  );

/**
 * Picture of a card as it would appear in the given slot (0-7) of a deck. If it
 * is known which forms the deck uses, `forms` lists them for the first slots.
 */
export function cardPictureUrl(card, slot, forms) {
  for (const form of forms ? [forms[slot]] : SLOT_FORMS[slot] ?? []) {
    if (card[`${form}_picture_url`]) return card[`${form}_picture_url`];
  }
  return card.picture_url;
}

export function cardImage(card, slot, forms) {
  const img = document.createElement("img");
  img.src = card ? cardPictureUrl(card, slot, forms) : "/static/images/blank_slot.png";
  if (card) {
    // The API sometimes lists art for a form before the file exists.
    const useNormalPicture = () => (img.src = card.picture_url);
    img.addEventListener("error", useNormalPicture, { once: true });
  }
  img.alt = card?.name ?? "Unknown card";
  img.title = img.alt;
  img.loading = "lazy";
  return img;
}

export function deckLink(deck, cards) {
  const link = document.createElement("a");
  link.className = "deck";
  link.href = copyDeckUrl(deck.card_ids, deck.tower_troop_id);
  link.target = "_blank";
  link.rel = "noopener";
  link.title = "Open in Clash Royale";
  link.append(...deck.card_ids.map((id, slot) => cardImage(cards.get(id), slot, deck.forms)));
  return link;
}
