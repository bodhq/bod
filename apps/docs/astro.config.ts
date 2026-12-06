import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { unified } from "@astrojs/markdown-remark";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

import { documentationMarkdown } from "./src/markdown";

const workspace = fileURLToPath(new URL("../../", import.meta.url));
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
        SiteTitle: "./src/components/SiteTitle.astro",
        Search: "./src/components/Search.astro",
      },
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/bodhq/bod" }],
      credits: false,
      favicon: "/brand/favicon.svg",
      expressiveCode: { themes: ["github-light", "github-dark"] },
      sidebar: [
        { label: "Dokumentace", link: "/" },
        {
          label: "Začínáme",
          items: [
            { label: "Co je bod", slug: "getting-started/introduction" },
            { label: "Instalace a provoz", slug: "operations/deployment" },
            { label: "Agendy a závislosti", slug: "getting-started/modules" },
          ],
        },
        {
          label: "Vývoj",
          items: [
            { label: "Lokální prostředí", slug: "development/setup" },
            { label: "Architektura", slug: "development/architecture" },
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
