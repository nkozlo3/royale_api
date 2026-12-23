/** What the site knows about a question, to send along with it. */

export interface Card {
  id: number;
  name: string;
  rarity: string;
  elixir: number | null;
  evolution_picture_url: string | null;
  hero_picture_url: string | null;
  active: boolean;
}

/** The parts of /win_rates.json used here. */
export interface SiteData {
  cards: Card[];
  tower_troops: { id: number; name: string }[];
  decks: { card_ids: number[]; games: number; wins: number }[];
}

export interface Notes {
  cards: Record<string, string>;
  strategy: string;
}

export type Slot = [slot: number, card: Card];

const MAX_CARDS = 16;
export const DECK_SIZE = 8;

/** "The P.E.K.K.A's" -> " the pekka s " */
const words = (text: string) =>
  ` ${(text.toLowerCase().replaceAll(".", "").match(/[a-z0-9]+/g) ?? []).join(" ")} `;

/** The cards named in `text`. "Dark Prince" does not also count as "Prince". */
export function mentionedCards(text: string, cards: Card[]): Card[] {
  let rest = words(text);
  const found: Card[] = [];
  for (const card of [...cards].sort((a, b) => b.name.length - a.name.length)) {
    const name = words(card.name).trim().replace(/^the /, "");
    // Allow "musketeers" for Musketeer and "archer" for Archers.
    const pattern = new RegExp(` ${name.replace(/s$/, "")}s? `, "g");
    const next = rest.replace(pattern, " | ");
    if (next !== rest) found.push(card);
    rest = next;
  }
  return found;
}

/** How these eight cards did in ranked battles, or null without enough games. */
export function deckRecord(slots: Slot[], decks: SiteData["decks"]): string | null {
  if (slots.length !== DECK_SIZE) return null;
  const key = (ids: number[]) => [...ids].sort((a, b) => a - b).join();
  const wanted = key(slots.map(([, card]) => card.id));
  const deck = decks.find((d) => key(d.card_ids) === wanted);
  if (!deck) return null;
  return (
    `These exact eight cards won ${Math.round((100 * deck.wins) / deck.games)}% of ` +
    `${deck.games} recent ranked games on record, counting every tower troop.`
  );
}

export function deckNote(slots: Slot[], towerTroop: string | null): string {
  const tower = towerTroop
    ? `Tower troop on the player's crown towers: ${towerTroop}.`
    : "The player has not said which tower troop they use.";
  if (!slots.length) return `The player has not added a deck.\n${tower}`;
  const lines = slots.map(([slot, card]) => {
    // Slot 1 takes an evolution, slot 2 a hero, slot 3 either.
    let form = "";
    if ((slot === 0 || slot === 2) && card.evolution_picture_url) form = ", evolved";
    else if ((slot === 1 || slot === 2) && card.hero_picture_url) form = ", as hero";
    return `- ${card.name}: ${card.elixir ?? "varies"} elixir, ${card.rarity}${form}`;
  });
  return [`The player's deck (${lines.length} of 8 cards):`, ...lines, tower].join("\n");
}

/** Notes on the cards involved, the deck's record and all the strategy notes. */
export function findNotes(
  question: string,
  previousQuestion: string,
  slots: Slot[],
  data: SiteData,
  notes: Notes
): string {
  // A follow-up like "and on defence?" only makes sense with the question before.
  const named = mentionedCards(
    `${previousQuestion}\n${question}`,
    data.cards.filter((card) => card.active)
  );
  const names = [...new Set([...slots.map(([, card]) => card), ...named].map((c) => c.name))]
    .filter((name) => Object.hasOwn(notes.cards, name))
    .slice(0, MAX_CARDS);
  const parts = [];
  const record = deckRecord(slots, data.decks);
  if (record) parts.push(record);
  if (names.length) {
    parts.push("Cards:\n" + names.map((n) => `- ${n}: ${notes.cards[n]}`).join("\n"));
  }
  parts.push(notes.strategy.trim());
  return parts.join("\n\n");
}
