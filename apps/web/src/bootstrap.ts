import type { applyAppearance } from "../../../packages/core-web/src/appearance/attributes";

// bezi v head pred prvnim vykreslenim, bez cekani na aplikacni baliky
export function prepareAppearance(apply: typeof applyAppearance) {
  const root = document.documentElement;
  root.toggleAttribute(
    "data-auth-entry",
    /^\/(login|activate|password-reset)\/?$/i.test(location.pathname),
  );
  let dark = matchMedia("(prefers-color-scheme: dark)").matches;
  try {
    const theme = localStorage.getItem("theme");
    if (theme === "light" || theme === "dark") dark = theme === "dark";
    const appearance = JSON.parse(localStorage.getItem("bod-appearance-storage") ?? "null")?.state;
    if (appearance && typeof appearance === "object") apply(appearance);
  } catch {
    // bez ulozenych predvoleb zustava dostupny motiv prohlizece
  }
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}
