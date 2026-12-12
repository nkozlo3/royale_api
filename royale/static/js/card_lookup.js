const MIN_PARTIAL_LENGTH = 3;
const MAX_SUGGESTIONS = 5;

/** "Mini P.E.K.K.A" -> "minipekka" */
const normalize = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** How many letters must be added, removed or changed to turn a into b. */
function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      current.push(Math.min(change, previous[j] + 1, current[j - 1] + 1));
    }
    previous = current;
  }
  return previous[b.length];
}

/**
 * Cards to suggest while someone is typing, best match first: the exact name, then
 * names that start with the text, then names that contain it. Without any of those,
 * similarly spelled names. An empty text gives all cards.
 */
export function matchCards(text, cards) {
  const key = normalize(text);
  const rank = (name) => (name === key ? 0 : name.startsWith(key) ? 1 : 2);
  const matches = [...cards.values()]
    .filter((card) => card.active)
    .map((card) => ({ card, name: normalize(card.name) }))
    .filter(({ name }) => name.includes(key))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
    .map(({ card }) => card);
  if (matches.length) return matches;

  const { card, suggestions } = findCard(text, cards);
  if (card) return [card];
  return suggestions.map((name) => [...cards.values()].find((c) => c.active && c.name === name));
}

/**
 * Find the card a user means. Returns { card } or, if there is no clear match,
 * { suggestions } with the names of similar cards.
 *
 * An exact name always wins, so "prince" is Prince and never Princess. Otherwise
 * a fragment is accepted when only one card contains it ("snowball").
 */
export function findCard(text, cards) {
  const key = normalize(text);
  const known = [...cards.values()]
    .filter((card) => card.active)
    .map((card) => ({ card, key: normalize(card.name) }));

  const exact = known.find((k) => k.key === key);
  if (exact) return { card: exact.card };

  let similar = key.length >= MIN_PARTIAL_LENGTH ? known.filter((k) => k.key.includes(key)) : [];
  if (similar.length === 1) return { card: similar[0].card };
  if (!similar.length) {
    const tolerance = Math.floor(key.length / 3);
    similar = known
      .map((k) => ({ ...k, distance: editDistance(key, k.key) }))
      .filter((k) => k.distance <= tolerance)
      .sort((a, b) => a.distance - b.distance);
  }
  return { suggestions: similar.slice(0, MAX_SUGGESTIONS).map((k) => k.card.name) };
}
