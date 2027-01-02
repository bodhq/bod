import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test } from "@playwright/test";
import postcss from "postcss";

const template = readFileSync(
  resolve(__dirname, "../../../packages/core-api/bod_core/auth/templates/reset.html"),
  "utf8",
).replace("cid:$banner", "data:,");

test("email media overrides only raise priority when the inline fallback wins", async ({
  page,
}) => {
  await page.setContent(template);
  // Keep author shorthands intact. CSSOM expands one declaration into several sides.
  const properties = new Set<string>();
  for (const css of await page.locator("style").allTextContents()) {
    postcss.parse(css).walkDecls((decl) => {
      if (decl.important) properties.add(decl.prop);
    });
  }
  for (const [width, colorScheme] of [
    [320, "light"],
    [768, "dark"],
    [320, "dark"],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme });
    const result = await page.evaluate(
      (properties) => {
        const unnecessary: string[] = [];
        let checked = 0;
        for (const sheet of document.styleSheets) {
          for (const media of sheet.cssRules) {
            if (!(media instanceof CSSMediaRule) || !matchMedia(media.conditionText).matches)
              continue;
            for (const rule of media.cssRules) {
              if (!(rule instanceof CSSStyleRule)) continue;
              for (const prop of properties) {
                if (rule.style.getPropertyPriority(prop) !== "important") continue;
                const value = rule.style.getPropertyValue(prop);
                for (const node of document.querySelectorAll(rule.selectorText)) {
                  const read = () => getComputedStyle(node).getPropertyValue(prop);
                  const applied = read();
                  rule.style.setProperty(prop, value);
                  if (read() === applied) unnecessary.push(`${rule.selectorText} ${prop}`);
                  rule.style.setProperty(prop, value, "important");
                  checked++;
                }
              }
            }
          }
        }
        return {
          checked,
          unnecessary,
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      },
      [...properties],
    );
    expect(result.checked).toBeGreaterThan(0);
    expect(result.unnecessary).toEqual([]);
    expect(result.overflow).toBe(false);
  }
});
