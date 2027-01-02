// Disposable playground only. The temporary role leaves an audit history.
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { chromium, expect, request, webkit } from "@playwright/test";

import { signIn } from "./workflow-helpers";

async function main() {
  const [flag, directory, baseURL, engine = "chromium"] = process.argv.slice(2);
  if (flag !== "--disposable" || !directory || !["chromium", "webkit"].includes(engine))
    throw new Error("Expected --disposable PLAYGROUND_DIRECTORY WEB_ORIGIN [chromium|webkit]");
  const read = (file: string) => readFile(join(directory, file), "utf8");
  const state = JSON.parse(await read("state.json"));
  const local = /^http:\/\/(localhost|127\.0\.0\.1):[0-9]+$/;
  if (!baseURL || !local.test(baseURL) || !local.test(state.base))
    throw new Error("Local playground only");
  const { id, username } = state.accounts["skola.ucitel01"];
  const admin = await request.newContext({
    baseURL: state.base,
    extraHTTPHeaders: { Origin: state.base },
  });
  const browser = await (engine === "webkit" ? webkit : chromium).launch();
  async function call(path: string, method = "GET", data?: unknown) {
    const response = await admin.fetch(`/api/v1/${path}`, { method, data, maxRedirects: 0 });
    if (!response.ok())
      throw new Error(`${method} ${path.split("/")[0]} HTTP ${response.status()}`);
    if (response.status() !== 204) return response.json();
  }
  try {
    await call("auth/login", "POST", JSON.parse(await read("admin.json")));
    const user = `admin/users/${id}`;
    const original = await call(user);
    expect(original.username).toBe("skola.ucitel01");
    expect(original.roles).toEqual(["teacher"]);
    const page = await browser.newPage({ baseURL, reducedMotion: "reduce", locale: "cs-CZ" });
    await signIn(page, { username, password: (await read("password")).trim() });
    const me = async () => (await page.request.get("/api/v1/auth/me")).json();
    expect((await me()).id).toBe(id);
    const code = `pilot.${randomUUID()}`;
    const role = `admin/roles/${code}`;
    const name = "Přejímka rozvrhu";
    const grant = await call("admin/roles", "POST", {
      code,
      name,
      permission_codes: ["timetable.read", "timetable.edit", "timetable.substitute"],
    });
    try {
      await call(user, "PATCH", { role_codes: [...original.roles, code] });
      const switched = await page.request.put("/api/v1/auth/active-role", {
        headers: { Origin: baseURL, "X-Requested-With": "bod" },
        data: { role_code: code },
      });
      expect(switched.status()).toBe(200);
      await page.clock.install();
      await page.goto("/app/timetable?view=changes");
      const workspace = page.locator(".substitution-workspace");
      await expect(workspace).toBeVisible({ timeout: 15000 });
      const changes = async () =>
        (await page.request.get("/api/v1/timetable/lesson-changes")).status();
      expect(await changes()).toBe(200);
      console.log("substitution visible and allowed");
      await call(role, "PUT", {
        name,
        expected_revision: grant.revision,
        permission_codes: ["timetable.read"],
      });
      expect(await changes()).toBe(403);
      await page.clock.fastForward(61000);
      await expect(workspace).toHaveCount(0);
      await expect(page.locator(".schedule-controls")).toBeVisible();
      expect((await me()).permissions).toEqual(["timetable.read"]);
      await page.reload();
      await expect(page.locator(".schedule-controls")).toBeVisible();
      await expect(workspace).toHaveCount(0);
      console.log("revoked on server, open tab and reload");
    } finally {
      const current = await call(user);
      if (current.roles.includes(code))
        await call(user, "PATCH", {
          role_codes: current.roles.filter((r: string) => r !== code),
        });
      await call(role, "DELETE");
      expect((await call(user)).roles).toEqual(original.roles);
      expect((await call("admin/roles")).some((r: { code: string }) => r.code === code)).toBe(
        false,
      );
      console.log("original roles restored");
    }
  } finally {
    await browser.close();
    await admin.dispose();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
