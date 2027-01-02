const { chmod, mkdtemp, readFile, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { chromium } = require("@playwright/test");
const { signIn } = require("../scenarios/workflow-helpers.cjs");

// Only the local disposable school started by the browser job can receive its password.
module.exports = async function demoSession(config) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL)) throw new Error("Local demo required");
  const directory = await mkdtemp(join(tmpdir(), "bod-e2e-"));
  const clean = () => rm(directory, { recursive: true, force: true });
  try {
    const browser = await chromium.launch();
    try {
      const password = (await readFile(process.env.BOD_E2E_DEMO_PASSWORD_FILE, "utf8")).trim();
      const session = async (username) => {
        const page = await browser.newPage({ baseURL, locale: "cs-CZ" });
        await page.route("**/*", (route) =>
          new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort(),
        );
        await signIn(page, { username, password });
        const path = join(directory, `${username}.json`);
        await page.context().storageState({ path });
        await chmod(path, 0o600);
        await page.close();
        return path;
      };
      process.env.BOD_DEMO_STORAGE_STATE = await session("skola.admin");
      process.env.BOD_TEACHER_STORAGE_STATE = await session("skola.ucitel02");
    } finally {
      await browser.close();
    }
    return clean;
  } catch {
    await clean();
    throw new Error("Could not initialize the local school session");
  }
};
