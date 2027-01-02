// Run against a disposable school fixture; credentials stay outside the repository.
import fs from "node:fs/promises";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { chromium, expect } from "@playwright/test";

import { attendanceRoster, openPage, roomFinderLayout, signIn, wcagTags } from "./workflow-helpers";

async function main() {
  const [fixtureFile, outputDirectory] = process.argv.slice(2);
  if (!fixtureFile || !outputDirectory)
    throw new Error(
      "Usage: node tests/e2e/scenarios/school-workflows.ts access.json output-directory",
    );
  const fixture = JSON.parse(await fs.readFile(fixtureFile, "utf8"));
  await fs.mkdir(outputDirectory, { recursive: true });
  const browser = await chromium.launch();
  const reports: {
    target: string;
    title: string;
    violations: { id: string; impact: string | null | undefined; targets: unknown[] }[];
    layouts: { width: number; fontSize: string; overflow: boolean; clippedControls: string[] }[];
  }[] = [];
  const errors: string[] = [];
  try {
    const context = await browser.newContext({
      baseURL: fixture.origin,
      viewport: { width: 1440, height: 1050 },
      colorScheme: "light",
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await signIn(page, fixture.manager);
    const pages = [
      "/app",
      `/app/classbook?den=${fixture.day}`,
      "/app/school",
      "/app/rooms",
      "/app/timetable",
      "/app/settings/profile",
      "/app/settings/appearance",
      "/app/settings/security",
    ];
    for (const target of pages) {
      await openPage(page, target);
      const axe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
      const entry: (typeof reports)[number] = {
        target,
        title: await page.locator("h1").first().innerText(),
        violations: axe.violations.map(({ id, impact, nodes }) => ({
          id,
          impact,
          targets: nodes.map((node) => node.target),
        })),
        layouts: [],
      };
      reports.push(entry);
      const slug = (target.split("?")[0] ?? target).replaceAll("/", "-");
      await page.screenshot({ path: path.join(outputDirectory, `${slug}-desktop.png`) });
      for (const fontSize of ["100%", "200%"])
        for (const width of [1440, 390, 320]) {
          await page.locator("html").evaluate((element, value) => {
            element.style.fontSize = value;
          }, fontSize);
          await page.setViewportSize({ width, height: 1050 });
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
          );
          const clippedControls = await page
            .locator(".ui-button")
            .evaluateAll((buttons) =>
              buttons
                .filter(
                  (button) =>
                    button.getClientRects().length && button.scrollWidth > button.clientWidth + 2,
                )
                .map((button) => button.textContent?.trim() ?? ""),
            );
          entry.layouts.push({ width, fontSize, overflow, clippedControls });
          if (clippedControls.length)
            errors.push(
              `${target}: clipped buttons at ${width}px / ${fontSize}: ${clippedControls.join(", ")}`,
            );
          if (overflow) errors.push(`${target}: horizontal overflow at ${width}px / ${fontSize}`);
        }
      if (entry.violations.length)
        errors.push(`${target}: ${entry.violations.length} axe violations`);
      await page.locator("html").evaluate((element) => {
        element.style.fontSize = "";
      });
      await page.setViewportSize({ width: 1440, height: 1050 });
      if (target === "/app/rooms") await roomFinderLayout(page);
      console.log(`${target}: ${entry.title}; axe=${entry.violations.length}`);
    }
    await context.clearCookies();
    await signIn(page, fixture.teacher);
    await page.goto("/app/settings/profile");
    const firstName = page.getByLabel("Jméno", { exact: true });
    await firstName.fill(`${await firstName.inputValue()} – rozepsáno`);
    await page.getByRole("link", { name: "Třídnice", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "Opustit neuložené změny?" });
    await expect(dialog).toBeVisible();
    const close = dialog.getByRole("button", { name: "Zrušit", exact: true });
    const discard = dialog.getByRole("button", { name: "Zahodit změny a odejít", exact: true });
    await discard.focus();
    await discard.press("Tab");
    await expect(close).toBeFocused();
    await close.press("Shift+Tab");
    await expect(discard).toBeFocused();
    await close.click();
    await expect(dialog).toHaveCount(0);
    await expect(firstName).toHaveValue(/rozepsáno/);
    await page.getByRole("link", { name: "Třídnice", exact: true }).first().click();
    await page.getByRole("button", { name: "Zahodit změny a odejít", exact: true }).click();
    await page.goto(`/app/classbook?den=${fixture.day}`);
    const { roster, person, checkbox } = await attendanceRoster(page, fixture);
    await person.getByRole("button", { name: /^Podrobnosti:/ }).click();
    const radio = person.getByRole("radio", { name: /^Přítomen:/ });
    await expect(radio).toBeChecked();
    await radio.press("ArrowRight");
    const absent = person.getByRole("radio", { name: /^Chybí:/ });
    await expect(absent).toBeChecked();
    await expect(checkbox).toBeChecked();
    await absent.press("ArrowLeft");
    await expect(radio).toBeChecked();
    await expect(checkbox).not.toBeChecked();
    const metrics = await page.evaluate(() => {
      const measure = (selector: string) => {
        const element = document.querySelector(selector);
        if (!element) throw new Error(`Missing element: ${selector}`);
        const box = element.getBoundingClientRect();
        return {
          fontSize: getComputedStyle(element).fontSize,
          width: box.width,
          height: box.height,
        };
      };
      return {
        body: measure("body"),
        student: measure(".attendance-name"),
        attendance: measure(".attendance-person .ui-choice > span"),
        save: measure(".lesson-save-bar button"),
        status: measure(".lesson-save-bar .ui-form-feedback"),
      };
    });
    const lastNote = roster.getByRole("button", { name: /^Podrobnosti:/ }).last();
    await lastNote.focus();
    const focusVisible = await lastNote.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const bar = document.querySelector(".lesson-save-bar")?.getBoundingClientRect();
      return Boolean(bar && box.top >= 0 && box.bottom <= bar.top);
    });
    if (!focusVisible) errors.push("Attendance note focus is covered by the save bar.");
    await roster.evaluate((element) => element.scrollIntoView({ block: "start" }));
    const teacherAxe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    if (teacherAxe.violations.length)
      errors.push(`Teacher classbook: ${teacherAxe.violations.map((v) => v.id).join(", ")}`);
    await page.screenshot({ path: path.join(outputDirectory, "classbook-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await roster.evaluate((element) => element.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: path.join(outputDirectory, "classbook-mobile.png") });
    await page.locator("html").evaluate((element) => {
      element.style.fontSize = "200%";
    });
    await roster.evaluate((element) => element.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: path.join(outputDirectory, "classbook-text-200.png") });
    const saveBar = page.locator(".lesson-save-bar");
    await saveBar.scrollIntoViewIfNeeded();
    await expect(saveBar.getByRole("button").last()).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: path.join(outputDirectory, "classbook-actions-200.png") });
    const clippedSaveButtons = await page
      .locator(".lesson-save-bar .ui-button")
      .evaluateAll((buttons) =>
        buttons
          .filter((button) => button.scrollWidth > button.clientWidth + 2)
          .map((button) => button.textContent),
      );
    if (clippedSaveButtons.length) errors.push("Classbook save button text is clipped at 200%.");
    await page.setViewportSize({ width: 1440, height: 1050 });
    await page.emulateMedia({ colorScheme: "dark" });
    await openPage(page, `/app/classbook?den=${fixture.day}`);
    await attendanceRoster(page, fixture);
    await expect(page.locator("html")).toHaveClass(/dark/);
    const darkAxe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    if (darkAxe.violations.length)
      errors.push(`Dark classbook: ${darkAxe.violations.map((v) => v.id).join(", ")}`);
    await page.screenshot({ path: path.join(outputDirectory, "classbook-dark.png") });
    await fs.writeFile(
      path.join(outputDirectory, "report.json"),
      JSON.stringify(
        {
          reports,
          metrics,
          focusVisible,
          teacherViolations: teacherAxe.violations,
          darkViolations: darkAxe.violations,
          errors,
        },
        null,
        2,
      ),
    );
    if (errors.length) throw new Error(errors.join("\n"));
    expect(metrics.attendance.height).toBeGreaterThanOrEqual(44);
    expect(Number.parseFloat(metrics.student.fontSize)).toBeGreaterThanOrEqual(16);
    console.log(
      "PASS: school accessibility, 320–1440px reflow, 200% text, full roster, radio keyboard navigation and readable targets.",
    );
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
