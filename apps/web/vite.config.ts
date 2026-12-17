import { createHash } from "node:crypto";
import { readdirSync, readFileSync, type Stats, unwatchFile, watchFile } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";

import { federation } from "@module-federation/vite";
import tailwind from "@tailwindcss/postcss";
import react from "@vitejs/plugin-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sbom from "rollup-plugin-sbom";
import { defineConfig, normalizePath } from "vite";

import { applyAppearance } from "../../packages/core-web/src/appearance/attributes";
import { ShellPlaceholder } from "../../packages/core-web/src/shell/components/ShellFrame";
import { prepareAppearance } from "./src/bootstrap";

// One build contract for the application host and independently shipped agendas.
export default defineConfig(({ mode }): import("vite").UserConfig => {
  const workspace = resolve(import.meta.dirname, "../..");
  const id = process.env.BOD_MODULE;
  if (id && !/^[a-z][a-z0-9_]*$/.test(id)) throw new Error("Invalid module identifier");
  const root = id ? resolve(workspace, "modules", id, "web") : import.meta.dirname;
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const source = id ? dirname(resolve(root, pkg.exports["."])) : resolve(root, "src");
  const moduleNames = readdirSync(resolve(workspace, "modules"), { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => item.name);
  const shared: Record<string, object> = {};
  for (const name of [
    "react",
    "react-dom",
    "react-dom/client",
    "react/jsx-runtime",
    "react/jsx-dev-runtime",
    "@tanstack/react-query",
    "@bod/core",
  ]) {
    shared[name] = {
      singleton: true,
      import: id ? false : name,
      requiredVersion: false,
      allowNodeModulesSuffixMatch: true,
    };
  }
  for (const name of moduleNames.filter(
    (name) =>
      name === id ||
      `@bod/${name}` in (pkg.dependencies ?? {}) ||
      `@bod/${name}` in (pkg.devDependencies ?? {}),
  )) {
    shared[`@bod/${name}`] = {
      singleton: true,
      import: name === id ? resolve(source, "public.ts") : false,
      requiredVersion: false,
      ...(name === id ? { version: pkg.version } : {}),
    };
  }
  return {
    root,
    cacheDir: resolve(
      process.env.BOD_CACHE_DIR ??
        resolve(
          process.env.XDG_CACHE_HOME ?? resolve(homedir(), ".cache"),
          "bod",
          createHash("sha256").update(workspace).digest("hex").slice(0, 12),
        ),
      "vite",
      id ?? "web",
    ),
    base: id ? `/modules/${id}/${pkg.version}/` : "/",
    publicDir: id ? false : "public",
    plugins: [
      react(),
      !id && {
        name: "refresh-workspace-core",
        apply: "serve",
        configureServer(server) {
          const coreSource = `${normalizePath(resolve(workspace, "packages/core-web/src"))}/`;
          let timer: ReturnType<typeof setTimeout> | undefined;
          let moduleTimer: ReturnType<typeof setTimeout> | undefined;
          const moduleManifests = moduleNames.map((name) =>
            resolve(workspace, "modules", name, "web/dist/mf-manifest.json"),
          );
          // hotovy manifest muze pri sestaveni zmizet a vzniknout znovu mimo strom hosta
          const refreshModule = (current: Stats, previous: Stats) => {
            if (!current.size || current.mtimeMs === previous.mtimeMs) return;
            clearTimeout(moduleTimer);
            moduleTimer = setTimeout(() => {
              server.ws.send({ type: "full-reload" });
            }, 250);
          };
          for (const manifest of moduleManifests)
            watchFile(manifest, { interval: 500, persistent: false }, refreshModule);
          // federovane jadro je predkompilovane; zmena zdroje vyzaduje i novou cache
          const refreshCore = (file: string) => {
            if (!normalizePath(file).startsWith(coreSource) || !/\.tsx?$/.test(file)) return;
            clearTimeout(timer);
            timer = setTimeout(() => {
              void server.restart(true).catch((error: Error) => {
                server.config.logger.error(error.message);
              });
            }, 250);
          };
          server.watcher.add(coreSource);
          server.watcher.on("change", refreshCore);
          server.httpServer?.once("close", () => {
            clearTimeout(timer);
            clearTimeout(moduleTimer);
            server.watcher.off("change", refreshCore);
            for (const manifest of moduleManifests) unwatchFile(manifest, refreshModule);
          });
        },
      },
      !id && {
        name: "app-shell-prerender",
        transformIndexHtml(html) {
          return {
            html: html
              .replace("<!--app-shell-->", renderToStaticMarkup(createElement(ShellPlaceholder)))
              .replace(
                /href="(\/brand\/(?:favicon\.svg|favicon\.png|apple-touch-icon\.png)|\/favicon\.ico)"/g,
                `href="$1?v=${createHash("sha256")
                  .update(readFileSync(resolve(import.meta.dirname, "public/brand/favicon.svg")))
                  .digest("hex")
                  .slice(0, 12)}"`,
              ),
            tags: [
              {
                tag: "script",
                children: `(${prepareAppearance.toString()})(${applyAppearance.toString()})`,
                injectTo: "head",
              },
            ],
          };
        },
      },
      process.env.BOD_SBOM === "1" &&
        sbom({
          specVersion: "1.6",
          outDir: "sbom",
          outFilename: "web.cdx",
          saveTimestamp: false,
          generateSerial: true, // Required by GitHub's SBOM attestation parser.
          includeWellKnown: false,
          beforeCollect(bom) {
            // pnpm invokes every agenda build from the host package directory.
            const component = bom.metadata.component;
            if (id && component) {
              component.name = id;
              component.version = pkg.version;
              component.purl = `pkg:npm/%40bod/${id}@${pkg.version}`;
              component.bomRef.value = component.purl;
            }
          },
        }),
      federation({
        name: id ?? "bod",
        filename: "remoteEntry.js",
        // host inicializuje sdileni jen ve vstupu aplikace, aby HMR zachovalo exporty komponent
        hostInitInjectLocation: id ? "html" : "entry",
        manifest: true,
        dts: false,
        exposes: id
          ? {
              "./plugin": resolve(source, "entry.tsx"),
              "./definition": resolve(source, "module.ts"),
              "./public": resolve(source, "public.ts"),
            }
          : {},
        shared,
      }),
    ],
    optimizeDeps: { exclude: ["pdfjs-dist/build/pdf.worker.min.mjs?url"] },
    css: { postcss: { plugins: [tailwind()] } },
    resolve: { alias: { "@": resolve(workspace, "apps/web/src") } },
    build: {
      target: "es2022",
      outDir: resolve(root, "dist"),
      // otevrene vyvojove stranky musi docist i chunky predchoziho sestaveni
      emptyOutDir: !id || mode !== "development",
      ...(id ? { rollupOptions: { input: resolve(source, "entry.tsx") } } : {}),
    },
    server: {
      proxy: {
        "/api": process.env.BOD_API_URL || "http://127.0.0.1:8000",
        "/health": process.env.BOD_API_URL || "http://127.0.0.1:8000",
        "/modules": process.env.BOD_MODULE_ASSETS_URL || "http://127.0.0.1:8080",
      },
    },
  };
});
