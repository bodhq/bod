import { createRequire } from "node:module";

import postcss from "postcss";

// Poštovní klienti bez <style> potřebují výchozí vzhled přímo na prvcích.
// Vyšší prioritu dovolíme jen tam, kde ji přepis těchto hodnot vyžaduje.
const { JSDOM } = createRequire(new URL("../../apps/web/package.json", import.meta.url))("jsdom");
const overrides = new Map([
  ["(prefers-color-scheme: dark)", new Set(["color", "background-color", "border-color"])],
  ["(max-width: 480px)", new Set(["padding"])],
]);

export function checkMailStyles(html) {
  const { window } = new JSDOM(html);
  try {
    const { document } = window;
    for (const tag of document.querySelectorAll("[style]")) {
      postcss.parse(`x{${tag.getAttribute("style")}}`).walkDecls((decl) => {
        if (decl.important) throw new Error("Inline !important");
      });
    }
    for (const style of document.querySelectorAll("style")) {
      postcss.parse(style.textContent).walkDecls((decl) => {
        if (!decl.important) return;
        const rule = decl.parent;
        const media = rule.parent;
        if (
          rule.type !== "rule" ||
          media.type !== "atrule" ||
          media.name !== "media" ||
          media.parent.type !== "root" ||
          !overrides.get(media.params)?.has(decl.prop)
        )
          throw decl.error("Unexpected !important in email");
        for (const selector of rule.selectors) {
          const elements = [...document.querySelectorAll(selector)];
          if (
            !elements.length ||
            elements.some(({ style }) => {
              const inline =
                style.getPropertyValue(decl.prop) ||
                (decl.prop === "border-color" && style.borderTopColor);
              return !inline || inline === decl.value;
            })
          )
            throw decl.error(`No inline value to override for ${selector}`);
        }
      });
    }
  } finally {
    window.close();
  }
}
