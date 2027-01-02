import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { unified } from "@astrojs/markdown-remark";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

import { documentationMarkdown } from "./src/markdown";
import { community, guides, schoolLinks, technicalGuides } from "./src/navigation";
import { sourceFile, sourceRoot } from "./src/repository";

const site = process.env.DOCS_SITE ?? "https://docs.bodhq.cz";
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
  site,
  publicDir: "../web/public",
  cacheDir: resolve(cache, "astro/docs"),
  devToolbar: { enabled: false },
  markdown: {
    processor: unified({
      // revize v konfiguraci zneplatni i ulozene html nezmenenych stranek
      remarkPlugins: [[documentationMarkdown, { sourceFile, sourceRoot }]],
    }),
  },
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
    resolve: {
      alias: { "@docs": fileURLToPath(new URL("./src", import.meta.url)) },
    },
  },
  integrations: [
    {
      name: "docs-robots",
      hooks: {
        "astro:build:done": ({ dir }) => {
          // Verejna napoveda sdili ikony s aplikaci, ale ma vlastni pravidla pro roboty.
          const sitemap = new URL("/sitemap-index.xml", site);
          writeFileSync(
            new URL("robots.txt", dir),
            `User-agent: *\nAllow: /\nSitemap: ${sitemap}\n`,
          );
        },
      },
    },
    starlight({
      title: "Nápověda pro školy",
      routeMiddleware: "./src/route-middleware.ts",
      description: "Návody pro žáky, rodiče, učitele, správce škol a vývojáře.",
      defaultLocale: "root",
      locales: { root: { label: "Čeština", lang: "cs" } },
      customCss: ["./src/styles/docs.css"],
      components: {
        Head: "./src/components/Head.astro",
        PageTitle: "./src/components/PageTitle.astro",
        Hero: "./src/components/Hero.astro",
        SiteTitle: "./src/components/SiteTitle.astro",
        SocialIcons: "./src/components/SocialIcons.astro",
        Search: "./src/components/Search.astro",
      },
      social: [
        { icon: "discord", label: "Discord", href: community },
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/bodhq/bod",
        },
      ],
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
        {
          tag: "link",
          attrs: {
            rel: "shortcut icon",
            href: `/favicon.ico?v=${iconVersion}`,
          },
        },
        {
          tag: "link",
          attrs: {
            rel: "apple-touch-icon",
            sizes: "180x180",
            href: `/brand/apple-touch-icon.png?v=${iconVersion}`,
          },
        },
      ],
      expressiveCode: {
        themes: ["github-light", "github-dark"],
        defaultProps: { wrap: true },
      },
      sidebar: [
        { label: "Úvod nápovědy", link: "/" },
        ...guides,
        ...schoolLinks,
        ...technicalGuides,
      ],
    }),
  ],
});
