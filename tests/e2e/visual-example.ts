import type { Page } from "@playwright/test";

import { resolve } from "node:path";

// pouze testovaci prohlizec nahradi vstup galerie, zdroje nejsou v produkcnim sestaveni.
export async function example(page: Page, source: string, search = "") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const fixture = resolve(__dirname, "../..", source).replaceAll("\\", "/");
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    (route) => route.abort(),
  );
  await page.route("**/gallery/views/GalleryView.tsx*", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export {default} from ${JSON.stringify(`/@fs${fixture}`)}; document.documentElement.dataset.exampleLoaded = "true"`,
    }),
  );
  await page.goto(`/app/dev/ui${search}`);
}
