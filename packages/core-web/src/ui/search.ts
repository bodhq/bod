// hledani jmen funguje i bez diakritiky
export function searchText(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("cs")
    .trim();
}

export function textMatcher(query: string, mode: "phrase" | "words" = "phrase") {
  const text = searchText(query);
  const terms = mode === "words" ? text.split(/\s+/) : [text];
  return (...fields: unknown[]) => {
    if (!text) return true;
    const value = searchText(fields.join(" "));
    return terms.every((term) => value.includes(term));
  };
}
