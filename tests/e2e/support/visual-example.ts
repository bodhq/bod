import type { Page } from "@playwright/test";

import { resolve } from "node:path";

// pouze testovaci prohlizec nahradi vstup aplikace, zdroje nejsou v produkcnim sestaveni.
export async function example(page: Page, source: string, search = "") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const fixture = resolve(__dirname, "../../..", source).replaceAll("\\", "/");
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    (route) => route.abort(),
  );
  await page.route("**/src/application/Application.tsx*", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `import "/src/application/i18n/index.ts"; export {default as Application} from ${JSON.stringify(`/@fs${fixture}`)}; document.documentElement.dataset.exampleLoaded = "true"`,
    }),
  );
  await page.goto(`/__examples__${search}`);
}
