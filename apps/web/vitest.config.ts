import { homedir } from "node:os";
import path from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

import { extensionRegistry } from "./config/extension-owners.ts";
import { moduleNames, webPackage, workspace } from "./config/modules.ts";

export default defineConfig({
  root: workspace,
  plugins: [react(), extensionRegistry()],
  cacheDir: path.join(process.env.BOD_CACHE_DIR ?? path.join(homedir(), ".cache/bod"), "vitest"),
  test: {
    coverage: {
      excludeAfterRemap: true,
      include: [
        "apps/web/src/**/*.{ts,tsx}",
        "packages/core-web/src/**/*.{ts,tsx}",
        "modules/*/web/src/**/*.{ts,tsx}",
      ],
      exclude: ["**/*.d.ts"],
      thresholds: { lines: 19, statements: 18.5, functions: 15.5, branches: 14.5 },
      reporter: ["text-summary", "json-summary"],
      reportsDirectory: path.join(
        process.env.BOD_CACHE_DIR ?? path.join(homedir(), ".cache/bod"),
        "coverage/web",
      ),
    },
    environment: "jsdom",
    globals: true,
    maxWorkers: 2,
    setupFiles: ["./apps/web/vitest.setup.ts"],
    include: ["tests/web/**/*.test.{ts,tsx}"],
  },
  resolve: {
    alias: {
      "@core": path.resolve(import.meta.dirname, "../../packages/core-web/src"),
      "@application": path.resolve(import.meta.dirname, "./src/application"),
      ...Object.fromEntries(
        moduleNames.map((name) => [`@modules/${name}`, webPackage(name).source]),
      ),
      "@bod/api-client": path.resolve(import.meta.dirname, "../../packages/api-client/src"),
      react: path.resolve(import.meta.dirname, "node_modules/react"),
      "react-dom": path.resolve(import.meta.dirname, "node_modules/react-dom"),
      "@tanstack/react-query": path.resolve(
        import.meta.dirname,
        "node_modules/@tanstack/react-query",
      ),
      "@testing-library/react": path.resolve(
        import.meta.dirname,
        "node_modules/@testing-library/react",
      ),
    },
  },
});
