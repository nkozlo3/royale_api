import { searchDecks } from "./deck_search.js";

/** See `adjustedWinRate`. */
export const EXTRA_WINS = 100;

export const winRate = ({ games, wins }) => wins / games;

/** Share of all decks played. Every battle has two. */
export const usageRate = ({ games }, battles) => games / (2 * battles);

/**
 * Where the true win rate probably is, as [low, high]: the 95% Wilson interval. It
 * is wide for decks with few games. It only accounts for luck, not for who plays.
 */
export function likelyRange({ games, wins }) {
  const z = 1.96;
  const rate = wins / games;
  const scale = 1 + z ** 2 / games;
  const center = (rate + z ** 2 / (2 * games)) / scale;
  const margin =
    (z / scale) * Math.sqrt((rate * (1 - rate)) / games + z ** 2 / (4 * games ** 2));
  return [center - margin, center + margin];
}

/**
 * Win rate pulled towards 50%, the more so the fewer games there are, so that
 * decks that were lucky in few games don't fill the top of the list.
 */
const adjustedWinRate = ({ games, wins }) => (wins + EXTRA_WINS) / (games + 2 * EXTRA_WINS);

// The values of the sort options in win_rates.html.
const SORT_KEYS = {
  usage: ({ games }) => games,
  adjusted: adjustedWinRate,
  pure: winRate,
};

/**
 * All decks matching `filter`, the `query`, `include` and `exclude` of searchDecks
 * in deck_search.js, highest first by `sort`. In a tie, the deck with more games comes first, as in `data`.
 */
export function findRatedDecks(data, filter, sort) {
  const key = SORT_KEYS[sort];
  return searchDecks(data, { ...filter, popular: true, limit: Infinity }).sort(
    (a, b) => key(b) - key(a)
  );
}

/** Cards as { id, share }, most used first: the share of the games of `decks`. */
export function cardUsage(decks) {
  const games = new Map();
  let total = 0;
  for (const deck of decks) {
    total += deck.games;
    for (const id of deck.card_ids) games.set(id, (games.get(id) ?? 0) + deck.games);
  }
  return [...games]
    .map(([id, count]) => ({ id, share: count / total }))
    .sort((a, b) => b.share - a.share);
}

/** Up to `count` decks that share no cards, preferring those that come first. */
export function separateDecks(decks, count) {
  const used = new Set();
  const separate = [];
  for (const deck of decks) {
    if (separate.length === count) break;
    if (deck.card_ids.some((id) => used.has(id))) continue;
    separate.push(deck);
    for (const id of deck.card_ids) used.add(id);
  }
  return separate;
}
