import { lstatSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

const demo = Boolean(process.env.BOD_E2E_DEMO_PASSWORD_FILE);
const baseURL =
  process.env.PLAYWRIGHT_BASE_URL ?? (demo ? "http://127.0.0.1:3100" : "http://localhost:3000");

const listing = process.argv.includes("--list");
const diagnostics = !process.env.CI && process.env.BOD_E2E_DIAGNOSTICS === "1";
const directory = path.resolve(
  process.env.BOD_CACHE_DIR ?? path.join(homedir(), ".cache/bod"),
  "playwright/private",
);
// pri chybe muze Playwright docasne zapsat i obsah otevrene stranky
if (!listing) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const stat = lstatSync(directory);
  if (
    !stat.isDirectory() ||
    (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0))
  )
    throw new Error("Pro výsledky Playwrightu použijte vlastní soukromý adresář s právy 0700.");
}

export default defineConfig({
  testDir: ".",
  testIgnore: [
    ...(process.env.BOD_VISUAL_SNAPSHOTS === "1" ? [] : ["**/visual/pixel-regression.spec.ts"]),
    ...(process.env.BOD_FULL_BRAND_AUDIT === "1" ? [] : ["**/visual/full-brand-audit.spec.ts"]),
  ],
  globalSetup: demo ? "./support/demo-session.ts" : undefined,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  outputDir: path.join(directory, "results"),
  preserveOutput: diagnostics ? "failures-only" : "never",
  reporter: listing
    ? "list"
    : diagnostics
      ? [
          ["./support/check-reporter.ts"],
          ["html", { outputFolder: path.join(directory, "report"), open: "never" }],
        ]
      : [["./support/check-reporter.ts"]],
  use: {
    baseURL,
    ignoreHTTPSErrors: process.env.PLAYWRIGHT_IGNORE_HTTPS_ERRORS === "1",
    trace: diagnostics ? "retain-on-failure" : "off",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    ...(process.env.BOD_WEBKIT_UI === "1"
      ? [
          {
            name: "webkit-ui",
            use: { ...devices["Desktop Safari"] },
            testMatch: [
              "**/visual/**/*.spec.ts",
              "**/controls/**/*.spec.ts",
              "**/application/settings-layout.spec.ts",
              "**/demo/**/*.spec.ts",
            ],
          },
        ]
      : []),
  ],
  webServer:
    process.env.PLAYWRIGHT_SKIP_WEBSERVER === "1"
      ? undefined
      : {
          command: demo ? "pnpm demo" : "pnpm --filter @bod/web dev",
          cwd: path.resolve(__dirname, "../.."),
          url: baseURL,
          reuseExistingServer: !process.env.CI,
          timeout: (demo ? 480 : 120) * 1000,
        },
});
