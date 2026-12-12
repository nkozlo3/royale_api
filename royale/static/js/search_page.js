import { loadData } from "./data.js";
import { setUpDeckSearch } from "./deck_search_form.js";

try {
  setUpDeckSearch(await loadData());
} catch (error) {
  document.getElementById("results").replaceChildren();
  document.getElementById("status").textContent = error.message;
}
