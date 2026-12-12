// The chosen cards in the address of the search page, like /search/?with=1-2&without=3

/** Address of the search page for { include, exclude }, as given by a card filter. */
export function searchUrl({ include = [], exclude = [] }) {
  const params = new URLSearchParams();
  if (include.length) params.set("with", include.join("-"));
  if (exclude.length) params.set("without", exclude.join("-"));
  return params.size ? `/search/?${params}` : "/search/";
}

/** The opposite, from the part of the address that starts with the question mark. */
export function readSearchUrl(query) {
  const params = new URLSearchParams(query);
  const ids = (name) => (params.get(name) ?? "").split("-").filter(Boolean).map(Number);
  return { include: ids("with"), exclude: ids("without") };
}
