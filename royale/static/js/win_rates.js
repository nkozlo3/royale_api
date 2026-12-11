import { searchDecks } from "./deck_search.js";

/** See `adjustedWinRate`. */
export const EXTRA_WINS = 100;

export const winRate = ({ games, wins }) => wins / games;

/** Share of all decks played. Every battle has two. */
export const usageRate = ({ games }, battles) => games / (2 * battles);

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
 * All decks matching `query` (see deck_search.js), highest first by `sort`. In
 * a tie, the deck with more games comes first, as in `data`.
 */
export function findRatedDecks(data, query, sort) {
  const key = SORT_KEYS[sort];
  return searchDecks(data, { query, popular: true, limit: Infinity }).sort(
    (a, b) => key(b) - key(a)
  );
}
