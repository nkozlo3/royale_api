import { searchDecks } from "./deck_search.js";

/** See `sortableWinRate`. */
export const EXTRA_WINS = 100;

export const winRate = ({ games, wins }) => wins / games;

/** Share of all decks played. Every battle has two. */
export const usageRate = ({ games }, battles) => games / (2 * battles);

/**
 * Win rate pulled towards 50%, the more so the fewer games there are. Otherwise
 * the top of the list would be decks that were lucky in few games.
 */
export const sortableWinRate = ({ games, wins }) =>
  (wins + EXTRA_WINS) / (games + 2 * EXTRA_WINS);

const SORT_KEYS = { winRate: sortableWinRate, usage: ({ games }) => games };

/** All decks matching `query` (see deck_search.js), best first by `sort`. */
export function findRatedDecks(data, query, sort) {
  const key = SORT_KEYS[sort];
  return searchDecks(data, { query, popular: true, limit: Infinity }).sort(
    (a, b) => key(b) - key(a)
  );
}
