import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { type Plugin, runnerImport } from "vite";

export function appShell(root: string): Plugin {
  // konfigurace bezi primo v Node, vykresleni sdileneho TSX sverime Vite
  const preview = resolve(import.meta.dirname, "shell-preview.ts");
  const favicon = resolve(root, "public/brand/favicon.svg");
  const render = () => runnerImport<typeof import("./shell-preview.ts")>(preview, { root });
  let rendered: ReturnType<typeof render> | undefined;
  return {
    name: "app-shell-prerender",
    async transformIndexHtml(html) {
      const version = createHash("sha256").update(readFileSync(favicon)).digest("hex").slice(0, 12);
      // pri vyvoji pouzijeme stejny nahled do dalsiho restartu serveru
      rendered ??= render();
      const { module } = await rendered;
      return {
        html: html
          .replace("<!--app-shell-->", module.markup)
          .replace(
            /href="(\/brand\/(?:favicon\.svg|favicon\.png|apple-touch-icon\.png)|\/favicon\.ico)"/g,
            `href="$1?v=${version}"`,
          ),
        tags: [{ tag: "script", children: module.appearanceScript, injectTo: "head" }],
      };
    },
  };
}
