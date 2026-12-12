import { loadData } from "./data.js";
import { setUpDeckSearch } from "./deck_search_form.js";
import { readSearchUrl, searchUrl } from "./search_url.js";

try {
  setUpDeckSearch(await loadData(), {
    selection: readSearchUrl(location.search),
    // Keep the address up to date, for reloading and sharing.
    onSearch: (selection) => history.replaceState(null, "", searchUrl(selection)),
  });
} catch (error) {
  document.getElementById("results").replaceChildren();
  document.getElementById("status").textContent = error.message;
}
