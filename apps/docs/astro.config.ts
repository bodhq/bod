import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { unified } from "@astrojs/markdown-remark";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

import { documentationMarkdown } from "./src/markdown";

const workspace = fileURLToPath(new URL("../../", import.meta.url));
const iconVersion = createHash("sha256")
  .update(readFileSync(resolve(workspace, "apps/web/public/brand/favicon.svg")))
  .digest("hex")
  .slice(0, 12);
const cache =
  process.env.BOD_CACHE_DIR ??
  resolve(
    process.env.XDG_CACHE_HOME ?? resolve(homedir(), ".cache"),
    "bod",
    createHash("sha256").update(workspace.replace(/\/$/, "")).digest("hex").slice(0, 12),
  );

export default defineConfig({
  site: process.env.DOCS_SITE ?? "http://localhost:4321",
  publicDir: "../web/public",
  cacheDir: resolve(cache, "astro/docs"),
  devToolbar: { enabled: false },
  markdown: { processor: unified({ remarkPlugins: [documentationMarkdown] }) },
  vite: {
    cacheDir: resolve(cache, "vite/docs"),
    css: {
      postcss: {
        plugins: [
          {
            postcssPlugin: "bod-token-aliases",
            AtRule: {
              theme(rule) {
                // aliasy tokenu funguji i bez tailwind kompilatoru
                rule.replaceWith({ selector: ":root", nodes: rule.nodes });
              },
              layer(rule) {
                // sdilena tlacitka maji prednost pred vychozim vzhledem starlight
                if (
                  rule.params === "components" &&
                  rule.source?.input.file?.endsWith("/ui/styles/buttons.css")
                ) {
                  rule.replaceWith(rule.nodes);
                }
              },
            },
          },
        ],
      },
    },
    resolve: { alias: { "@docs": fileURLToPath(new URL("./src", import.meta.url)) } },
  },
  integrations: [
    starlight({
      title: "bod dokumentace",
      description: "Od první instalace školního systému bod po vývoj vlastní agendy.",
      defaultLocale: "root",
      locales: { root: { label: "Čeština", lang: "cs" } },
      customCss: ["./src/styles/docs.css"],
      components: {
        Head: "./src/components/Head.astro",
        Hero: "./src/components/Hero.astro",
        SiteTitle: "./src/components/SiteTitle.astro",
        Search: "./src/components/Search.astro",
      },
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/bodhq/bod" }],
      credits: false,
      favicon: `/brand/favicon.svg?v=${iconVersion}`,
      head: [
        {
          tag: "link",
          attrs: {
            rel: "icon",
            type: "image/png",
            sizes: "32x32",
            href: `/brand/favicon.png?v=${iconVersion}`,
          },
        },
        { tag: "link", attrs: { rel: "shortcut icon", href: `/favicon.ico?v=${iconVersion}` } },
        {
          tag: "link",
          attrs: {
            rel: "apple-touch-icon",
            sizes: "180x180",
            href: `/brand/apple-touch-icon.png?v=${iconVersion}`,
          },
        },
      ],
      expressiveCode: { themes: ["github-light", "github-dark"] },
      sidebar: [
        { label: "Dokumentace", link: "/" },
        {
          label: "Začínáme",
          items: [
            { label: "Co je bod", slug: "getting-started/introduction" },
            { label: "Instalace a provoz", slug: "operations/deployment" },
            { label: "Agendy a závislosti", slug: "getting-started/modules" },
            { label: "První nastavení školy", slug: "getting-started/school-setup" },
          ],
        },
        {
          label: "Vývoj",
          items: [
            { label: "Lokální prostředí", slug: "development/setup" },
            { label: "Architektura", slug: "development/architecture" },
            { label: "Analytické jádro rozvrhu", slug: "development/timetable-engine" },
            { label: "Mapa kódu", slug: "development/code-map" },
            { label: "První vlastní agenda", slug: "development/modules" },
            { label: "HTTP API", slug: "development/api" },
            { label: "Testování", slug: "development/testing" },
            { label: "CI a vydávání", slug: "development/releases" },
            { label: "Design systém", slug: "development/design-system" },
            { label: "Jak psát dokumentaci", slug: "development/documentation" },
          ],
        },
      ],
    }),
  ],
});
