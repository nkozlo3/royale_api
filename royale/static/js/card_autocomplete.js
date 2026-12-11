let nextId = 0;

/** Suggest card names for the last entry of a comma separated text input. */
export function addCardAutocomplete(input, cards) {
  const names = [...cards.values()].filter((c) => c.active).map((c) => c.name).sort();
  const list = document.createElement("datalist");
  list.id = `card-names-${nextId++}`;
  input.after(list);
  input.setAttribute("list", list.id);

  function update() {
    // A datalist replaces the whole value, so each option has to repeat
    // everything typed before the current name.
    const [, prefix, current] = input.value.match(/^(.*,)?(.*)$/);
    const [, marker, typed] = current.match(/^(\s*!?\s*)(.*)$/);
    const matches = typed
      ? names.filter((n) => n.toLowerCase().includes(typed.toLowerCase()))
      : [];
    list.replaceChildren(
      ...matches.slice(0, 8).map((name) => new Option("", (prefix ?? "") + marker + name))
    );
  }
  input.addEventListener("input", update);
}
