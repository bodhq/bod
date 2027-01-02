import type { Page } from "@playwright/test";

import { auditAccessibility } from "./accessibility";
import { auditBrandTokens } from "./brand-tokens";
import { auditConcentricity } from "./concentricity";
import { auditFocusKeyboard } from "./focus-keyboard";
import { auditHierarchy } from "./hierarchy";
import { auditI18nReadability } from "./i18n-readability";
import { auditLayoutHygiene } from "./layout-hygiene";
import { auditMotionStability } from "./motion-stability";
import { auditSpacing } from "./spacing";
import { applyPreferences, auditStatesPrefs } from "./states-prefs";
import {
  type AuditRuleId,
  auditRuleIds,
  type PreferencePreset,
  type RuleAuditResult,
  type ScreenAuditOptions,
  type ScreenAuditReport,
} from "./types";

/**
 * Spustí vybranou podmnožinu (výchozí: všech 10 pravidel) Brand Audit Enginu nad aktuálním stavem stránky.
 */
export async function runBrandAudit(
  page: Page,
  screen: string,
  options: ScreenAuditOptions & {
    role?: string;
    preferences?: PreferencePreset;
    pageErrors?: string[];
    consoleErrors?: string[];
  } = {},
): Promise<ScreenAuditReport> {
  const selected = new Set<AuditRuleId>(options.rules ?? auditRuleIds);
  const preferences: PreferencePreset = {
    theme: "light",
    corners: "soft",
    density: "standard",
    highContrast: false,
    reduceMotion: true,
    ...options.preferences,
  };

  await applyPreferences(page, preferences);

  const results: RuleAuditResult[] = [];

  if (selected.has("spacing")) results.push(await auditSpacing(page));
  if (selected.has("concentricity")) results.push(await auditConcentricity(page));
  if (selected.has("hierarchy"))
    results.push(await auditHierarchy(page, { requireSingleH1: options.requireSingleH1 }));
  if (selected.has("brand-tokens")) results.push(await auditBrandTokens(page));
  if (selected.has("layout-hygiene")) results.push(await auditLayoutHygiene(page));
  if (selected.has("accessibility")) results.push(await auditAccessibility(page));
  if (selected.has("motion-stability")) results.push(await auditMotionStability(page));
  if (selected.has("i18n-readability"))
    results.push(await auditI18nReadability(page, { checkTextZoom: options.checkTextZoom }));
  if (selected.has("states-prefs"))
    results.push(await auditStatesPrefs(page, { allowSkeletons: options.allowSkeletons }));
  if (selected.has("focus-keyboard") && options.checkFocusTraversal !== false)
    results.push(await auditFocusKeyboard(page));

  // Volitelný průchod přes další režimy rohů a hustot (bez reloadu stránky)
  if (options.sweepPreferences) {
    const extraFindings = [];
    let extraChecks = 0;
    let extraElements = 0;

    for (const corners of ["subtle", "round"] as const) {
      await applyPreferences(page, { ...preferences, corners });
      const res = await auditConcentricity(page);
      extraChecks += res.checked;
      extraElements += res.elements;
      for (const f of res.findings)
        extraFindings.push({ ...f, message: `[corners=${corners}] ${f.message}` });
    }
    for (const density of ["compact", "relaxed"] as const) {
      await applyPreferences(page, {
        ...preferences,
        corners: preferences.corners ?? "soft",
        density,
      });
      const res = await auditSpacing(page);
      extraChecks += res.checked;
      extraElements += res.elements;
      for (const f of res.findings)
        extraFindings.push({ ...f, message: `[density=${density}] ${f.message}` });
    }
    // Vrátíme výchozí preference
    await applyPreferences(page, preferences);

    const prefsResult = results.find((r) => r.rule === "states-prefs");
    if (prefsResult) {
      prefsResult.checked += extraChecks;
      prefsResult.elements += extraElements;
      prefsResult.findings.push(...extraFindings);
    } else {
      results.push({
        rule: "states-prefs",
        checked: extraChecks,
        elements: extraElements,
        findings: extraFindings,
      });
    }
  }

  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
  const pageErrors = options.pageErrors ?? [];
  const consoleErrors = options.consoleErrors ?? [];

  return {
    screen,
    role: options.role,
    viewport,
    preferences,
    results,
    pageErrors,
    consoleErrors,
    totalChecks: results.reduce((sum, r) => sum + r.checked, 0),
    totalElements: results.reduce((sum, r) => sum + r.elements, 0),
    totalFindings:
      results.reduce((sum, r) => sum + r.findings.length, 0) +
      pageErrors.length +
      consoleErrors.length,
  };
}
