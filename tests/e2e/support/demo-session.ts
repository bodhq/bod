import { chmod, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium, type FullConfig, webkit } from "@playwright/test";

import { signIn } from "../scenarios/workflow-helpers";

// Only the local disposable school started by the browser job can receive its password.
export default async function demoSession(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL || !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL))
    throw new Error("Local demo required");
  const directory = await mkdtemp(join(tmpdir(), "bod-e2e-"));
  const clean = () => rm(directory, { recursive: true, force: true });
  try {
    const browser = await (process.env.BOD_VISUAL_PROJECT === "webkit-ui"
      ? webkit
      : chromium
    ).launch();
    try {
      const passwordFile = process.env.BOD_E2E_DEMO_PASSWORD_FILE;
      if (!passwordFile) throw new Error("Missing password file");
      const password = (await readFile(passwordFile, "utf8")).trim();
      const session = async (username: string) => {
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
      if (process.env.BOD_FULL_BRAND_AUDIT === "1") {
        process.env.BOD_STUDENT_STORAGE_STATE = await session("skola.zak001");
        process.env.BOD_PARENT_STORAGE_STATE = await session("skola.rodic01");
      }
    } finally {
      await browser.close();
    }
    return clean;
  } catch {
    await clean();
    throw new Error("Could not initialize the local school session");
  }
}
