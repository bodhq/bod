import type { Page, Route } from "@playwright/test";

import { resolve } from "node:path";

// pouze testovaci prohlizec nahradi vstup aplikace, zdroje nejsou v produkcnim sestaveni.
export async function example(page: Page, source: string, search = "") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const root = process.env.BOD_HOST_ROOT?.replaceAll("\\", "/").replace(/\/+$/, "");
  const fixture = root
    ? `${root}/${source.replaceAll("\\", "/").replace(/^\/+/, "")}`
    : resolve(__dirname, "../../..", source).replaceAll("\\", "/");
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    (route) => route.abort(),
  );
  await loadExample(page, `/__examples__${search}`, `/@fs${fixture}`);
}

// Keep interception stable while Vite loads parallel dependencies.
export async function loadExample(page: Page, url: string, entry: string) {
  const pattern = "**/src/application/Application.tsx*";
  const serve = (route: Route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `import "/src/application/i18n/index.ts"; export {default as Application} from ${JSON.stringify(entry)}; document.documentElement.dataset.exampleLoaded = "true"`,
    });
  await page.route(pattern, serve);
  try {
    return await page.goto(url);
  } finally {
    await page.unroute(pattern, serve);
  }
}
