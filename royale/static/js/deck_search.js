import { findCard } from "./card_lookup.js";

export const DECK_SIZE = 8;
const DEFAULT_LIMIT = 32;

/** Turn "hog rider, !fireball" into sets of card ids, or throw an Error. */
function parseQuery(query, cards) {
  const include = new Set();
  const exclude = new Set();
  const problems = [];
  for (const term of query.split(",").map((t) => t.trim()).filter(Boolean)) {
    const name = term.replace(/^!\s*/, "");
    const { card, suggestions } = findCard(name, cards);
    if (card) {
      (term.startsWith("!") ? exclude : include).add(card.id);
    } else if (suggestions.length) {
      problems.push(`"${name}": did you mean ${suggestions.join(" or ")}?`);
    } else {
      problems.push(`"${name}" is not a card.`);
    }
  }
  if (problems.length) throw new Error(problems.join(" "));
  return { include, exclude };
}

/** Pick `count` random items (Fisher-Yates, stopped early). */
function sample(items, count) {
  const pool = [...items];
  const size = Math.min(count, pool.length);
  for (let i = 0; i < size; i++) {
    const j = i + Math.floor(Math.random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, size);
}

/**
 * Find decks in `data` (see data.js).
 *   query     card names, comma separated; ! in front of a name excludes it
 *   include   ids of cards the decks must contain, besides those in the query
 *   exclude   ids of cards they must not contain
 *   excludeTowers  ids of tower troops they must not use. If there are any, decks
 *                  whose tower troop is unknown are left out too
 *   popular   most popular decks first instead of a random selection
 * Throws an Error to show to the user if the search makes no sense.
 */
export function searchDecks(
  { cards, decks },
  {
    query = "",
    include = [],
    exclude = [],
    excludeTowers = [],
    popular = false,
    limit = DEFAULT_LIMIT,
  }
) {
  const typed = parseQuery(query, cards);
  const wanted = new Set([...typed.include, ...include]);
  const unwanted = new Set([...typed.exclude, ...exclude]);

  const both = [...wanted].filter((id) => unwanted.has(id));
  if (both.length) {
    const names = both.map((id) => cards.get(id).name).join(", ");
    throw new Error(`These cards are both required and excluded: ${names}.`);
  }
  if (wanted.size > DECK_SIZE) {
    throw new Error(`A deck only holds ${DECK_SIZE} cards.`);
  }

  const banned = new Set(excludeTowers);
  const towerAllowed = (id) => !banned.size || (id != null && !banned.has(id));

  const matches = decks.filter(
    ({ card_ids, tower_troop_id }) =>
      towerAllowed(tower_troop_id) &&
      [...wanted].every((id) => card_ids.includes(id)) &&
      !card_ids.some((id) => unwanted.has(id))
  );
  return popular ? matches.slice(0, limit) : sample(matches, limit);
}
