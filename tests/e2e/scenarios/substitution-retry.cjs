// Only for disposable Czech demo schools. The correction leaves an audit history.
const fs = require("node:fs/promises");
const { chromium, webkit, expect } = require("@playwright/test");
const { signIn } = require("./workflow-helpers.cjs");

async function main() {
  const [flag, file, engine = "chromium"] = process.argv.slice(2);
  if (flag !== "--disposable" || !file || !["chromium", "webkit"].includes(engine))
    throw new Error(
      "Usage: node tests/e2e/scenarios/substitution-retry.cjs --disposable access.json [chromium|webkit]",
    );
  const fixture = JSON.parse(await fs.readFile(file, "utf8"));
  const { origin: baseURL, date } = fixture;
  if (
    !/^http:\/\/(localhost|127\.0\.0\.1):[0-9]+$/.test(baseURL) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  )
    throw new Error("Expected local demo origin and ISO date");
  const tomorrow = new Date(date);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const browser = await (engine === "webkit" ? webkit : chromium).launch();
  const account = async (credentials) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 1410, height: 840 },
      reducedMotion: "reduce",
      locale: "cs-CZ",
    });
    const page = await context.newPage();
    await signIn(page, credentials);
    return page;
  };
  try {
    const p = await account(fixture.admin);
    const student = await account(fixture.student);
    const schedule = async (page) => {
      const response = await page.request.get("/api/v1/timetable/schedule", {
        params: { date_from: date, date_to: tomorrow.toISOString().slice(0, 10) },
      });
      expect(response.ok()).toBe(true);
      return response.json();
    };
    const original = await schedule(student),
      all = await schedule(p);
    const lesson = original.find((l) => l.room_id && !l.change_type);
    if (!lesson) throw new Error("No unchanged lesson with a room");
    const busy = all.filter((l) => l.starts_at === lesson.starts_at);
    const clash = busy.find((l) => l.room_code && l.room_id !== lesson.room_id);
    const free = all.find((l) => l.room_id && !busy.some((r) => r.room_id === l.room_id));
    if (!clash || !free) throw new Error("Need both a conflicting and an available room");
    const current = async () => {
      const rows = await schedule(student);
      expect(rows.length).toBe(original.length);
      for (const l of rows) {
        const o = original.find((o) => o.timetable_entry_id === l.timetable_entry_id);
        for (const k of ["teacher_id", "subject_id", "group_id", "starts_at", "ends_at"])
          expect(l[k]).toBe(o[k]);
        if (o !== lesson) expect(l.room_id).toBe(o.room_id);
      }
      return rows.find((r) => r.timetable_entry_id === lesson.timetable_entry_id);
    };
    p.setDefaultTimeout(7500);
    const go = async () => {
      await p.goto(
        `/app/timetable?view=changes&changesTab=lessons&changesFrom=${date}&focusLesson=${lesson.timetable_entry_id}:${date}`,
      );
      await p.locator(".substitution-lesson").first().waitFor({ timeout: 30000 });
      const checkbox = p.locator(".substitution-lesson");
      await expect(checkbox).toHaveCount(1);
      await checkbox.click();
      await p.getByRole("button", { name: "Upravit hodiny" }).click();
    };
    const button = (name) => p.getByRole("button", { name, exact: true });
    const change = async (code) => {
      await p.getByRole("combobox", { name: "Náhradní učebna" }).click();
      await p.getByRole("option", { name: code, exact: true }).click();
      await button("Zkontrolovat změnu").click();
    };
    await go();
    await change(clash.room_code);
    await p
      .getByText(/Učebna je ve stejnou dobu obsazená/)
      .first()
      .waitFor();
    await expect(button("Potvrdit změnu")).toHaveCount(0);
    console.log("collision blocked");
    await button("Upravit změnu").click();
    await change(free.room_code);
    expect((await current()).room_id).toBe(lesson.room_id);
    console.log("student unchanged before confirmation");
    const requests = [],
      responses = [];
    await p.route("**/api/v1/timetable/lesson-changes/batch-command", async (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      const res = await route.fetch();
      expect(res.status()).toBe(200);
      responses.push(await res.json());
      // Discard the first response only after the actual command committed.
      if (requests.length === 1) return route.abort("connectionreset");
      await route.fulfill({ response: res });
    });
    await button("Potvrdit změnu").click();
    await expect.poll(() => responses.length).toBe(1);
    expect((await current()).room_id).toBe(free.room_id);
    await button("Potvrdit změnu").dblclick();
    await expect(button("Potvrdit změnu")).toHaveCount(0);
    expect(requests.length).toBe(2);
    expect(requests[0].command_id).toBeTruthy();
    expect(requests[1]).toEqual(requests[0]);
    expect(responses[1]).toEqual(responses[0]);
    expect(responses[0].changes.length).toBe(1);
    console.log("replay OK");
    await go();
    await change(lesson.room_code);
    await button("Potvrdit změnu").click();
    await expect(button("Potvrdit změnu")).toHaveCount(0);
    expect(requests.length).toBe(3);
    expect((await current()).room_id).toBe(lesson.room_id);
    console.log("correction OK");
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
