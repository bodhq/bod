import { homedir } from "node:os";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: ".",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  outputDir: path.join(
    process.env.BOD_CACHE_DIR ?? path.join(homedir(), ".cache/bod"),
    "playwright/results",
  ),
  reporter: process.argv.includes("--list")
    ? "list"
    : [
        ["./check-reporter.ts"],
        [
          "html",
          {
            outputFolder: path.join(
              process.env.BOD_CACHE_DIR ?? path.join(homedir(), ".cache/bod"),
              "playwright/report",
            ),
            open: "never",
          },
        ],
      ],
  use: {
    baseURL,
    ignoreHTTPSErrors: process.env.PLAYWRIGHT_IGNORE_HTTPS_ERRORS === "1",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer:
    process.env.PLAYWRIGHT_SKIP_WEBSERVER === "1"
      ? undefined
      : {
          command: "pnpm --filter @bod/web dev",
          url: baseURL,
          reuseExistingServer: !process.env.CI,
          timeout: 120 * 1000,
        },
});
