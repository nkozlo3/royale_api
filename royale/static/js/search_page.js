import { loadData } from "./data.js";
import { setUpDeckSearch } from "./deck_search_form.js";

try {
  const form = setUpDeckSearch(await loadData());
  form.requestSubmit(); // show some decks straight away
} catch (error) {
  document.getElementById("status").textContent = error.message;
}
