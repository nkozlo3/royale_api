import { loadData } from "./data.js";
import { setUpDeckSearch } from "./deck_search_form.js";

try {
  const form = setUpDeckSearch(await loadData());
  const shuffle = form.querySelector("[type=submit]");
  const update = () => (shuffle.disabled = form.elements.order.value === "popular");
  for (const option of form.elements.order) option.addEventListener("change", update);

  form.requestSubmit(); // show some decks straight away
  update(); // browsers may remember the order from an earlier visit
} catch (error) {
  document.getElementById("results").replaceChildren();
  document.getElementById("status").textContent = error.message;
}
