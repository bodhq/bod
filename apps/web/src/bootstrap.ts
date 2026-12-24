import type { appearanceRules, applyAppearance, parseAppearance } from "@bod/core/bootstrap";

// bezi v head pred prvnim vykreslenim, bez cekani na aplikacni baliky
export function prepareAppearance(
  apply: typeof applyAppearance,
  parse: typeof parseAppearance,
  rules: typeof appearanceRules,
) {
  const root = document.documentElement;
  root.toggleAttribute(
    "data-auth-entry",
    location.pathname !== "/" && !/^\/app(?:\/|$)/i.test(location.pathname),
  );
  let dark = matchMedia("(prefers-color-scheme: dark)").matches;
  let appearance: unknown;
  try {
    const theme = localStorage.getItem("theme");
    if (theme === "light" || theme === "dark") dark = theme === "dark";
    appearance = JSON.parse(localStorage.getItem("bod-appearance-storage") ?? "null")?.state;
  } catch {
    // bez ulozenych predvoleb zustava dostupny motiv prohlizece
  }
  apply(parse(appearance, rules));
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}
