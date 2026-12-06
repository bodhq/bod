import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

import { federation } from "@module-federation/vite";
import tailwind from "@tailwindcss/postcss";
import react from "@vitejs/plugin-react";
import sbom from "rollup-plugin-sbom";
import { defineConfig } from "vite";

// One build contract for the application host and independently shipped agendas.
export default defineConfig((): import("vite").UserConfig => {
  const workspace = resolve(import.meta.dirname, "../..");
  const id = process.env.BOD_MODULE;
  if (id && !/^[a-z][a-z0-9_]*$/.test(id)) throw new Error("Invalid module identifier");
  const root = id ? resolve(workspace, "modules", id, "web") : import.meta.dirname;
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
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
      import: name === id ? resolve(root, "public.ts") : false,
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
        manifest: true,
        dts: false,
        exposes: id
          ? { "./plugin": resolve(root, "entry.tsx"), "./public": resolve(root, "public.ts") }
          : {},
        shared,
      }),
    ],
    css: { postcss: { plugins: [tailwind()] } },
    resolve: { alias: { "@": resolve(workspace, "apps/web/src") } },
    build: {
      target: "es2022",
      outDir: resolve(root, "dist"),
      emptyOutDir: true,
      ...(id ? { rollupOptions: { input: resolve(root, "entry.tsx") } } : {}),
    },
    server: {
      proxy: {
        "/api": "http://127.0.0.1:8000",
        "/health": "http://127.0.0.1:8000",
        "/modules": "http://127.0.0.1:8080",
      },
    },
  };
});
