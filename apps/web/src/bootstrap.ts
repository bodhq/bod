// bezi v head pred prvnim vykreslenim, bez cekani na aplikacni baliky
export function prepareAppearance() {
  const root = document.documentElement;
  try {
    const theme = localStorage.getItem("theme");
    root.classList.toggle(
      "dark",
      theme === "dark" ||
        ((!theme || theme === "system") && matchMedia("(prefers-color-scheme: dark)").matches),
    );
    const appearance = JSON.parse(localStorage.getItem("bod-appearance-storage") ?? "null")?.state;
    if (appearance?.reduceMotion) root.dataset.reduceMotion = "true";
    if (appearance?.sidebarCollapsed) root.dataset.sidebarCollapsed = "true";
  } catch {
    root.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches);
  }
  root.style.colorScheme = root.classList.contains("dark") ? "dark" : "light";
}
