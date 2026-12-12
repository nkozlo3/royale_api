const PAGE_SIZE = 30;

/**
 * Wire up #results and the Show More button. `createItem` gets an item and its
 * position, starting at 1, and returns an element. Returns a function that shows
 * a new list of items.
 */
export function createResultsList(createItem) {
  const results = document.getElementById("results");
  const more = document.getElementById("more");
  let items = [];
  let shown = 0;

  function showMore() {
    const next = items.slice(shown, shown + PAGE_SIZE);
    results.append(...next.map((item, i) => createItem(item, shown + i + 1)));
    shown += next.length;
    more.hidden = shown >= items.length;
  }
  more.addEventListener("click", showMore);

  return (newItems) => {
    items = newItems;
    shown = 0;
    results.replaceChildren();
    showMore();
  };
}

export const countDecks = (count) =>
  `${count.toLocaleString()} ${count === 1 ? "deck" : "decks"}`;
