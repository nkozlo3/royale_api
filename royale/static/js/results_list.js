const PAGE_SIZE = 30;

/**
 * Wire up #results and the Show More button. `createItem` gets an item and its
 * position, starting at 1, and returns an element. Returns a function that shows
 * a new list of items; with `keepLength`, at least as many of them as before.
 */
export function createResultsList(createItem) {
  const results = document.getElementById("results");
  const more = document.getElementById("more");
  let items = [];
  let shown = 0;

  function showMore(count) {
    const next = items.slice(shown, shown + count);
    results.append(...next.map((item, i) => createItem(item, shown + i + 1)));
    shown += next.length;
    more.hidden = shown >= items.length;
  }
  more.addEventListener("click", () => showMore(PAGE_SIZE));

  return (newItems, { keepLength = false } = {}) => {
    const count = keepLength ? Math.max(shown, PAGE_SIZE) : PAGE_SIZE;
    items = newItems;
    shown = 0;
    results.replaceChildren();
    showMore(count);
  };
}

export const countDecks = (count) =>
  `${count.toLocaleString()} ${count === 1 ? "deck" : "decks"}`;
