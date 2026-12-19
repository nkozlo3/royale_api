// The chosen cards and excluded tower troops in the address of the search page, like
// /search/?with=1-2&without=3&notower=4-5

/** Address of the search page for { include, exclude, excludeTowers }. */
export function searchUrl({ include = [], exclude = [], excludeTowers = [] }) {
  const params = new URLSearchParams();
  if (include.length) params.set("with", include.join("-"));
  if (exclude.length) params.set("without", exclude.join("-"));
  if (excludeTowers.length) params.set("notower", excludeTowers.join("-"));
  return params.size ? `/search/?${params}` : "/search/";
}

/** The opposite, from the part of the address that starts with the question mark. */
export function readSearchUrl(query) {
  const params = new URLSearchParams(query);
  const ids = (name) => (params.get(name) ?? "").split("-").filter(Boolean).map(Number);
  const selection = { include: ids("with"), exclude: ids("without") };
  const excludeTowers = ids("notower");
  return excludeTowers.length ? { ...selection, excludeTowers } : selection;
}
