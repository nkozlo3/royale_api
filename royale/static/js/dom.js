/** Create an element. Children can be elements or text. */
export function element(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

export const percent = (value, digits) =>
  value.toLocaleString(undefined, {
    style: "percent",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

export const longDate = (value) =>
  new Date(value).toLocaleDateString(undefined, { dateStyle: "long" });
