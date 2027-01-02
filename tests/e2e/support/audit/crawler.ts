import type { AuditRuleId, PreferencePreset, ScreenAuditReport } from "./types";

import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { expect, type Page, test } from "@playwright/test";

import { runBrandAudit } from "./runner";

export type CrawlRoleConfig = {
  role: "public" | "admin" | "teacher" | "student" | "parent";
  seedRoutes: string[];
  discoverPrefix?: string;
  maxRoutes?: number;
  /** Zda procházet i in-page přepínače (taby / segmented choice groups) bez href. */
  exploreTabs?: boolean;
  /** Zda provést sweep přes light/dark + subtle/round + compact/relaxed + 200% zoom na klíčových obrazovkách. */
  deepSweepRoutes?: string[];
  /** Zda vyžadovat pokrytí všech 10 modulů z modules/asterisk/module.json. */
  requireAllModules?: boolean;
};

export type CrawlSummary = {
  role: CrawlRoleConfig["role"];
  visitedRoutes: string[];
  discoveredTabs: number;
  discoveredOverlays: number;
  coveredModules: string[];
  missingModules: string[];
  totalScreensAudited: number;
  totalChecks: number;
  totalElements: number;
  totalFindings: number;
  reports: ScreenAuditReport[];
};

const REPO_ROOT = resolve(__dirname, "../../../..");

export function listShippedModules(): string[] {
  return globSync("*/module.json", { cwd: resolve(REPO_ROOT, "modules") })
    .map((file) => {
      const { id } = JSON.parse(readFileSync(resolve(REPO_ROOT, "modules", file), "utf8")) as {
        id: string;
      };
      return id;
    })
    .sort();
}

async function settleScreen(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolveFrame) =>
      requestAnimationFrame(() => requestAnimationFrame(resolveFrame)),
    );
  });
}

async function waitForAppReady(page: Page, isPublic: boolean) {
  const main = page
    .locator(isPublic ? ".login-main form, .login-panel, main" : "main.app-main")
    .first();
  await main.waitFor({ timeout: 20000 });
  await expect(main).not.toHaveText("", { timeout: 15000 });
  // Počkáme na zmizení skeletonů (mimo klasifikační průměry), ale nepadáme, pokud nějaký zůstane — zachytí ho pravidlo states-prefs
  await page
    .waitForFunction(
      () =>
        document.querySelectorAll("main .ui-skeleton:not(.grading-average-cell *)").length === 0,
      undefined,
      { timeout: 15000 },
    )
    .catch(() => {});
}

async function discoverNavLinks(page: Page, prefix: string): Promise<string[]> {
  return page.evaluate((allowedPrefix) => {
    const links = new Set<string>();
    for (const a of document.querySelectorAll<HTMLAnchorElement>(
      "nav a[href], [role='navigation'] a[href], .ui-sub-navigation a[href], .ui-settings-navigation a[href], .timetable-navigation a[href]",
    )) {
      try {
        const url = new URL(a.href);
        if (url.origin !== location.origin || url.hash) continue;
        if (!url.pathname.startsWith(allowedPrefix)) continue;
        url.searchParams.sort();
        links.add(url.pathname + url.search);
      } catch {
        // neplatný odkaz
      }
    }
    return [...links];
  }, prefix);
}

function normalizeUrl(raw: string, allowedPrefix: string): string | null {
  try {
    const url = new URL(raw);
    if (!url.pathname.startsWith(allowedPrefix) || url.hash) return null;
    url.searchParams.sort();
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

/**
 * Kanonický klíč obrazovky bez proměnlivých identifikátorů/dat (plan UUID, changesFrom/To),
 * aby stejná obrazovka (např. step=plans s/bez ?plan=UUID) nebyla auditována dvakrát.
 */
function canonicalScreenKey(path: string): string {
  const url = new URL(path, "http://localhost");
  for (const volatile of [
    "plan",
    "version",
    "changesFrom",
    "changesTo",
    "from",
    "to",
    "date",
    "day",
  ]) {
    url.searchParams.delete(volatile);
  }
  url.searchParams.sort();
  return url.pathname + url.search;
}

/**
 * Objeví všechny subkategorie a sub-subkategorie řízené navigačními tlačítky
 * (ViewSwitcher, SubNavigation, StepProgress, WorkspaceNavigation, SettingsNavigation),
 * které nemají vlastní <a href> ale po kliknutí mění URL query parametry.
 */
async function discoverNavButtonRoutes(
  page: Page,
  currentPath: string,
  prefix: string,
): Promise<string[]> {
  const found = new Set<string>();
  const buttonSelector = [
    ".module-topbar .responsive-navigation-links button:visible:not([aria-haspopup])",
    ".ui-sub-navigation button:visible:not([aria-haspopup])",
    ".timetable-navigation button:visible:not([aria-haspopup])",
    ".step-progress button:visible",
    ".ui-settings-navigation button:visible:not([aria-haspopup])",
    "main .responsive-navigation-links button:visible:not([aria-haspopup])",
  ].join(", ");

  const labels = await page
    .locator(buttonSelector)
    .evaluateAll((nodes) =>
      nodes
        .filter((el) => {
          if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true")
            return false;
          if (
            el.getAttribute("aria-current") === "page" ||
            el.getAttribute("aria-current") === "step" ||
            el.getAttribute("aria-pressed") === "true" ||
            el.getAttribute("aria-selected") === "true"
          )
            return false;
          if (el.closest("li")?.getAttribute("aria-current") === "step") return false;
          return true;
        })
        .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim())
        .filter(Boolean),
    )
    .catch(() => [] as string[]);

  const uniqueLabels = [...new Set(labels)].slice(0, 16);
  if (!uniqueLabels.length) return [];

  for (const label of uniqueLabels) {
    const beforeUrl = page.url();
    const target = page.locator(buttonSelector).filter({ hasText: label }).first();
    try {
      if (!(await target.isVisible({ timeout: 500 }).catch(() => false))) {
        await page.goto(currentPath, { waitUntil: "domcontentloaded" });
        await waitForAppReady(page, false);
      }
      const btn = page.locator(buttonSelector).filter({ hasText: label }).first();
      if (!(await btn.isVisible({ timeout: 500 }).catch(() => false))) continue;
      await btn.click({ timeout: 2000 });
      await page.waitForTimeout(150);
      const afterUrl = page.url();
      const normalized = normalizeUrl(afterUrl, prefix);
      if (normalized && normalized !== normalizeUrl(beforeUrl, prefix)) {
        found.add(normalized);
        // Z nově otevřené subkategorie rovnou posbíráme i její <a href> odkazy
        for (const subLink of await discoverNavLinks(page, prefix)) {
          found.add(subLink);
        }
      }
    } catch {
      // tlačítko už nebylo aktivní — pokračujeme dál
    }
  }

  // Vrátíme stránku zpět na původní URL před pokračováním auditu
  if (
    normalizeUrl(page.url(), prefix) !==
    normalizeUrl(new URL(currentPath, "http://localhost").href, prefix)
  ) {
    await page.goto(currentPath, { waitUntil: "domcontentloaded" });
    await waitForAppReady(page, false);
  }

  return [...found];
}

/**
 * Projede všechny obrazovky pro danou roli, včetně dynamicky nalezených odkazů,
 * vnořených tabů/přepínačů a vybraných vrstev (popover oznámení, paleta příkazů, mobilní drawer).
 */
export async function crawlAndAuditRole(
  page: Page,
  config: CrawlRoleConfig,
  options: {
    reportOnly?: boolean;
    rules?: readonly AuditRuleId[];
    viewports?: readonly { name: string; width: number; height: number }[];
    themes?: readonly ("light" | "dark")[];
  } = {},
): Promise<CrawlSummary> {
  const isPublic = config.role === "public";
  const viewports = options.viewports ?? [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ];
  const themes = options.themes ?? (["light", "dark"] as const);
  const maxRoutes = config.maxRoutes ?? 120;
  const routes = new Set<string>(config.seedRoutes);
  const queuedKeys = new Set<string>(config.seedRoutes.map(canonicalScreenKey));
  const enqueueRoute = (candidate: string) => {
    if (routes.size >= maxRoutes) return;
    const key = canonicalScreenKey(candidate);
    if (queuedKeys.has(key)) return;
    queuedKeys.add(key);
    routes.add(candidate);
  };
  const visited: string[] = [];
  const coveredModules = new Set<string>();
  const reports: ScreenAuditReport[] = [];
  let discoveredTabs = 0;
  let discoveredOverlays = 0;

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    // Na veřejných cestách (/login, /activate, /password-reset) vrací ověření relace /auth/me očekávaně 401
    if (isPublic && text.includes("status of 401")) return;
    consoleErrors.push(text);
  });

  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const path of routes) {
    if (visited.length >= maxRoutes) break;

    const urlObj = new URL(path, "http://localhost");
    const routeLabel = `${config.role} · ${path}`;
    const isDeepRoute = config.deepSweepRoutes?.includes(path) ?? false;

    await test.step(routeLabel, async () => {
      pageErrors.length = 0;
      consoleErrors.length = 0;

      await page.setViewportSize({ width: 1440, height: 900 });
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      if (!isPublic && !path.includes("neexistujici")) {
        expect.soft(response?.ok(), `${routeLabel} HTTP status`).toBe(true);
      }
      await waitForAppReady(page, isPublic);
      visited.push(path);

      const moduleSegment = urlObj.pathname.startsWith("/app/")
        ? urlObj.pathname.split("/")[2]
        : undefined;
      if (
        moduleSegment &&
        !["settings", "notifications", "neexistujici-stranka"].includes(moduleSegment)
      ) {
        coveredModules.add(moduleSegment);
      }

      if (config.discoverPrefix) {
        for (const found of await discoverNavLinks(page, config.discoverPrefix)) {
          enqueueRoute(found);
        }
        // Rekurzivní objevení subkategorií a sub-subkategorií řízených navigačními tlačítky (Rozvrh, Plánovač, Hodnocení, Úkoly, ...)
        for (const found of await discoverNavButtonRoutes(page, path, config.discoverPrefix)) {
          enqueueRoute(found);
        }
      }

      // 1. Audit základní obrazovky napříč viewporty a motivy
      // U hlubokých parametrických sub-subkategorií (např. jednotlivé kroky plánovače / evidence) vynecháme jen redundantní 4. kombinaci mobile/dark
      const isDeepSubRoute = urlObj.searchParams.size >= 2 && !isDeepRoute;
      for (const vp of viewports) {
        await settleScreen(page, vp.width, vp.height);
        for (const theme of themes) {
          if (isDeepSubRoute && vp.name === "mobile" && theme === "dark") continue;
          const prefs: PreferencePreset = {
            theme,
            corners: "soft",
            density: "standard",
            highContrast: false,
            reduceMotion: true,
          };
          const report = await runBrandAudit(page, `${path} [${vp.name}/${theme}]`, {
            role: config.role,
            rules: options.rules,
            preferences: prefs,
            requireSingleH1: true,
            checkFocusTraversal: vp.name === "desktop" && theme === "light",
            checkTextZoom: isDeepRoute && theme === "light",
            sweepPreferences: isDeepRoute && vp.name === "desktop" && theme === "light",
            pageErrors: [...pageErrors],
            consoleErrors: [...consoleErrors],
          });
          reports.push(report);

          if (!options.reportOnly && report.totalFindings > 0) {
            const formatted = report.results.flatMap((r) =>
              r.findings.map((f) => `[${r.rule}:${f.code}] ${f.selector} — ${f.message}`),
            );
            expect.soft(formatted, `${routeLabel} @ ${vp.name}/${theme}`).toEqual([]);
          }
        }
      }

      // 2. Úzký mobil 320px na klíčových obrazovkách (požadavek brand/docs/interface/review.md)
      if (isDeepRoute) {
        await settleScreen(page, 320, 700);
        const narrowReport = await runBrandAudit(page, `${path} [narrow-320/light]`, {
          role: config.role,
          rules: options.rules,
          preferences: { theme: "light", corners: "soft", density: "standard", reduceMotion: true },
          requireSingleH1: true,
          checkFocusTraversal: false,
          checkTextZoom: false,
          pageErrors: [...pageErrors],
          consoleErrors: [...consoleErrors],
        });
        reports.push(narrowReport);
      }

      // 3. Průzkum vnořených tabů / přepínačů pohledů na desktopu (pouze navigační taby a přepínače pohledu)
      if (config.exploreTabs) {
        await settleScreen(page, 1440, 900);
        const tabs = page.locator(
          'main [role="tab"]:visible, .ui-settings-navigation .ui-choice-group[data-layout="list"] > label:visible, .schedule-modes [role="radiogroup"] > label:visible',
        );
        const initialCount = Math.min(await tabs.count(), 8);
        const seenLabels = new Set<string>();
        for (let i = 0; i < initialCount; i++) {
          if (i >= (await tabs.count())) break;
          const tab = tabs.nth(i);
          const alreadySelected = await tab
            .evaluate(
              (el) =>
                el.getAttribute("aria-selected") === "true" ||
                Boolean(el.querySelector("input:checked")),
              undefined,
              { timeout: 2000 },
            )
            .catch(() => true);
          if (alreadySelected) continue;
          const tabText = (
            (await tab.innerText({ timeout: 2000 }).catch(() => "")) || `tab-${i + 1}`
          )
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 32);
          if (seenLabels.has(tabText)) continue;
          seenLabels.add(tabText);
          try {
            await tab.click({ timeout: 2000 });
            await page
              .waitForFunction(
                () =>
                  document.querySelectorAll("main .ui-skeleton:not(.grading-average-cell *)")
                    .length === 0,
                undefined,
                { timeout: 8000 },
              )
              .catch(() => {});
            await settleScreen(page, 1440, 900);
            discoveredTabs++;
            if (config.discoverPrefix) {
              for (const found of await discoverNavLinks(page, config.discoverPrefix)) {
                enqueueRoute(found);
              }
            }
            const tabReport = await runBrandAudit(page, `${path} [tab:${tabText}]`, {
              role: config.role,
              rules: options.rules,
              preferences: {
                theme: "light",
                corners: "soft",
                density: "standard",
                reduceMotion: true,
              },
              requireSingleH1: true,
              checkFocusTraversal: false,
              pageErrors: [...pageErrors],
              consoleErrors: [...consoleErrors],
            });
            reports.push(tabReport);
          } catch {
            // Tab zmizel po přepnutí předchozího — bezpečně pokračujeme
          }
        }
      }

      // 4. Průzkum klíčových globálních vrstev na domovské obrazovce (/app)
      if (!isPublic && path === "/app") {
        await settleScreen(page, 1440, 900);

        // 4a. Popover oznámení
        const bell = page.locator("button:has(.inbox-bell):visible").first();
        if (await bell.count()) {
          await bell.click({ timeout: 4000 }).catch(() => {});
          const popover = page.locator(".ui-popover:visible").first();
          if (await popover.isVisible().catch(() => false)) {
            discoveredOverlays++;
            await settleScreen(page, 1440, 900);
            reports.push(
              await runBrandAudit(page, `${path} [overlay:notifications]`, {
                role: config.role,
                rules: options.rules,
                preferences: {
                  theme: "light",
                  corners: "soft",
                  density: "standard",
                  reduceMotion: true,
                },
                requireSingleH1: false,
                checkFocusTraversal: false,
              }),
            );
            await page.keyboard.press("Escape");
          }
        }

        // 4b. Paleta příkazů
        const paletteTrigger = page.locator(".app-sidebar .ui-search-trigger:visible").first();
        if (await paletteTrigger.count()) {
          await paletteTrigger.click({ timeout: 4000 }).catch(() => {});
          const dialog = page.locator("[role='dialog']:visible, dialog[open]:visible").first();
          if (await dialog.isVisible().catch(() => false)) {
            discoveredOverlays++;
            await settleScreen(page, 1440, 900);
            reports.push(
              await runBrandAudit(page, `${path} [overlay:command-palette]`, {
                role: config.role,
                rules: options.rules,
                preferences: {
                  theme: "light",
                  corners: "soft",
                  density: "standard",
                  reduceMotion: true,
                },
                requireSingleH1: false,
                checkFocusTraversal: false,
              }),
            );
            await page.keyboard.press("Escape");
          }
        }

        // 4c. Mobilní navigační drawer
        await settleScreen(page, 390, 844);
        const menuTrigger = page.locator(".mobile-shell-header > button:visible").first();
        if (await menuTrigger.count()) {
          await menuTrigger.click({ timeout: 4000 }).catch(() => {});
          const drawer = page.locator(".mobile-navigation:visible, dialog[open]:visible").first();
          if (await drawer.isVisible().catch(() => false)) {
            discoveredOverlays++;
            await settleScreen(page, 390, 844);
            reports.push(
              await runBrandAudit(page, `${path} [overlay:mobile-drawer]`, {
                role: config.role,
                rules: options.rules,
                preferences: {
                  theme: "light",
                  corners: "soft",
                  density: "standard",
                  reduceMotion: true,
                },
                requireSingleH1: false,
                checkFocusTraversal: false,
              }),
            );
            await page.keyboard.press("Escape");
          }
        }
      }
    });
  }

  const shipped = config.requireAllModules ? listShippedModules() : [];
  const missingModules = shipped.filter((id) => !coveredModules.has(id));

  if (config.requireAllModules && !options.reportOnly) {
    expect(missingModules, "Moduly chybějící v pokrytí vizuálního auditu").toEqual([]);
  }

  return {
    role: config.role,
    visitedRoutes: visited,
    discoveredTabs,
    discoveredOverlays,
    coveredModules: [...coveredModules].sort(),
    missingModules,
    totalScreensAudited: reports.length,
    totalChecks: reports.reduce((sum, r) => sum + r.totalChecks, 0),
    totalElements: reports.reduce((sum, r) => sum + r.totalElements, 0),
    totalFindings: reports.reduce((sum, r) => sum + r.totalFindings, 0),
    reports,
  };
}

export function writeAuditReportArtifact(filePath: string, summary: CrawlSummary) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(summary, null, 2), "utf8");
}
