import { useLayoutEffect, useState } from "react";

// nahled nesmi menit ulozene nastaveni uctu ani prohlizece
export function usePreviewAppearance() {
  const [initial] = useState(() => {
    const root = document.documentElement;
    return {
      theme: root.classList.contains("dark") ? "dark" : "light",
      accent: root.dataset.accent ?? "lime",
      density: root.dataset.density ?? "standard",
      corners: root.dataset.corners ?? "soft",
      motion: root.dataset.reduceMotion === "true",
    };
  });
  const [preview, setPreview] = useState(initial);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = {
      dark: root.classList.contains("dark"),
      light: root.classList.contains("light"),
      scheme: root.style.colorScheme,
    };
    const attrs = {
      "data-accent": preview.accent,
      "data-density": preview.density,
      "data-corners": preview.corners,
      "data-reduce-motion": String(preview.motion),
    };
    const original = Object.keys(attrs).map((key) => [key, root.getAttribute(key)] as const);
    root.classList.toggle("dark", preview.theme === "dark");
    root.classList.toggle("light", preview.theme === "light");
    root.style.colorScheme = preview.theme;
    for (const [key, value] of Object.entries(attrs)) root.setAttribute(key, value);
    return () => {
      root.classList.toggle("dark", previous.dark);
      root.classList.toggle("light", previous.light);
      root.style.colorScheme = previous.scheme;
      for (const [key, value] of original)
        if (value === null) root.removeAttribute(key);
        else root.setAttribute(key, value);
    };
  }, [preview]);
  return [preview, setPreview, () => setPreview(initial)] as const;
}
