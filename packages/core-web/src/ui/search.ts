// hledani jmen funguje i bez diakritiky
export function searchText(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("cs")
    .trim();
}
