import { homedir } from "node:os";
import path from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  cacheDir: path.join(process.env.BOD_CACHE_DIR ?? path.join(homedir(), ".cache/bod"), "vitest"),
  test: {
    coverage: {
      allowExternal: true,
      reportsDirectory: path.join(
        process.env.BOD_CACHE_DIR ?? path.join(homedir(), ".cache/bod"),
        "coverage/web",
      ),
    },
    environment: "jsdom",
    globals: true,
    maxWorkers: 2,
    setupFiles: ["./vitest.setup.ts"],
    include: ["../../tests/web/**/*.test.{ts,tsx}"],
  },
  resolve: {
    alias: {
      "@core": path.resolve(import.meta.dirname, "../../packages/core-web/src"),
      "@application": path.resolve(import.meta.dirname, "./src/application"),
      ...Object.fromEntries(
        ["school", "rooms", "timetable", "classbook"].map((name) => [
          `@modules/${name}`,
          path.resolve(import.meta.dirname, `../../modules/${name}/web`),
        ]),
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
