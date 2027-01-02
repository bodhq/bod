import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { relative, resolve } from "node:path";

import { federation } from "@module-federation/vite";
import tailwind from "@tailwindcss/postcss";
import react from "@vitejs/plugin-react";
import sbom from "rollup-plugin-sbom";
import { defineConfig } from "vite";

import { appShell } from "./config/app-shell.ts";
import { chunkBudget } from "./config/chunk-budget.ts";
import { emojiData } from "./config/emoji-data.ts";
import { extensionRegistry } from "./config/extension-owners.ts";
import { moduleNames, webPackage, workspace } from "./config/modules.ts";
import { projectLicense } from "./config/project-license.ts";
import { refreshWorkspace } from "./config/refresh-workspace.ts";
import { schemaBuild } from "./config/schema-build.ts";

// spolecne sestaveni hostitele i samostatne distribuovanych agend
export default defineConfig(({ command, mode }): import("vite").UserConfig => {
  const id = process.env.BOD_MODULE;
  const local = command === "serve" && !id && process.env.BOD_FEDERATED !== "1";
  const { root, source, pkg, pluginEntry, publicEntry } = webPackage(id);
  // Identita federace zahrnuje cesty. Sestavení nesmí záviset na umístění projektu.
  const exposed = (file: string) => `./${relative(root, file).replaceAll("\\", "/")}`;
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
      import: name === id && publicEntry ? exposed(publicEntry) : false,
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
      !id && extensionRegistry(),
      schemaBuild(),
      projectLicense(),
      mode === "production" && chunkBudget(id),
      !id && emojiData(),
      !local && command === "serve" && !id && refreshWorkspace(),
      !id && appShell(root),
      process.env.BOD_SBOM === "1" &&
        sbom({
          specVersion: "1.6",
          outDir: "sbom",
          outFilename: "web.cdx",
          saveTimestamp: false,
          generateSerial: true, // GitHub vyzaduje seriove cislo pri overeni SBOM
          includeWellKnown: false,
          beforeCollect(bom) {
            // pnpm spousti sestaveni vsech agend z adresare hostitele
            const component = bom.metadata.component;
            if (id && component) {
              component.name = id;
              component.version = pkg.version;
              component.purl = `pkg:npm/%40bod/${id}@${pkg.version}`;
              component.bomRef.value = component.purl;
            }
          },
        }),
      !local &&
        federation({
          name: id ?? "bod",
          filename: "remoteEntry.js",
          // host inicializuje sdileni jen ve vstupu aplikace, aby HMR zachovalo exporty komponent
          hostInitInjectLocation: id ? "html" : "entry",
          manifest: true,
          dts: false,
          exposes:
            id && publicEntry
              ? {
                  "./plugin": exposed(pluginEntry),
                  "./definition": exposed(resolve(source, "module.ts")),
                  "./public": exposed(publicEntry),
                }
              : {},
          shared,
        }),
    ],
    optimizeDeps: { exclude: ["pdfjs-dist/build/pdf.worker.min.mjs?url"] },
    css: { postcss: { plugins: [tailwind()] } },
    resolve: {
      alias: [
        ...(local
          ? [
              {
                find: /^\.\/federated-runtime$/,
                replacement: resolve(root, "config/local-runtime.ts"),
              },
            ]
          : []),
        { find: "@", replacement: resolve(workspace, "apps/web/src") },
      ],
      dedupe: local ? ["react", "react-dom", "@tanstack/react-query"] : [],
    },
    build: {
      target: "es2022",
      // vychozi adresar .vite se do archivu webu nepribaluje
      license: { fileName: "third-party-licenses.txt" },
      outDir: resolve(root, "dist"),
      // otevrene vyvojove stranky musi docist i chunky predchoziho sestaveni
      emptyOutDir: !id || mode !== "development",
      rolldownOptions: id
        ? { input: pluginEntry }
        : {
            output: {
              codeSplitting: {
                includeDependenciesRecursively: false,
                groups: [
                  {
                    name: "calendar-vendor",
                    test: /node_modules[\\/](?:@daypicker[\\/]react|react-day-picker|date-fns)[\\/]/,
                  },
                ],
              },
            },
          },
    },
    server: {
      allowedHosts: ["host.docker.internal"],
      proxy: {
        "/api": process.env.BOD_API_URL || "http://127.0.0.1:8000",
        "/health": process.env.BOD_API_URL || "http://127.0.0.1:8000",
        "/modules": process.env.BOD_MODULE_ASSETS_URL || "http://127.0.0.1:8080",
      },
    },
  };
});
