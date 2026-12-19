// The chosen cards and tower troop in the address of the search page, like
// /search/?with=1-2&without=3&tower=4

/** Address of the search page for { include, exclude, towerTroop }. */
export function searchUrl({ include = [], exclude = [], towerTroop = null }) {
  const params = new URLSearchParams();
  if (include.length) params.set("with", include.join("-"));
  if (exclude.length) params.set("without", exclude.join("-"));
  if (towerTroop !== null) params.set("tower", towerTroop);
  return params.size ? `/search/?${params}` : "/search/";
}

/** The opposite, from the part of the address that starts with the question mark. */
export function readSearchUrl(query) {
  const params = new URLSearchParams(query);
  const ids = (name) => (params.get(name) ?? "").split("-").filter(Boolean).map(Number);
  const selection = { include: ids("with"), exclude: ids("without") };
  const [towerTroop] = ids("tower");
  return towerTroop ? { ...selection, towerTroop } : selection;
}
