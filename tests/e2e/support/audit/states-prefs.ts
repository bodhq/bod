import type { Page } from "@playwright/test";
import type { AuditFinding, PreferencePreset, RuleAuditResult } from "./types";

/**
 * In-page přepnutí preferencí motivu, rohů, hustoty a vysokého kontrastu bez reloadu stránky.
 */
export async function applyPreferences(page: Page, prefs: PreferencePreset): Promise<void> {
  if (prefs.theme) {
    await page.emulateMedia({
      colorScheme: prefs.theme,
      reducedMotion: prefs.reduceMotion === false ? "no-preference" : "reduce",
    });
  } else if (prefs.reduceMotion !== undefined) {
    await page.emulateMedia({
      reducedMotion: prefs.reduceMotion ? "reduce" : "no-preference",
    });
  }

  await page.evaluate(async (p) => {
    const root = document.documentElement;
    if (p.theme) {
      root.dataset.theme = p.theme;
      root.classList.toggle("dark", p.theme === "dark");
      root.classList.toggle("light", p.theme === "light");
      root.style.colorScheme = p.theme;
    }
    if (p.corners) root.dataset.corners = p.corners;
    if (p.density) root.dataset.density = p.density;
    if (p.highContrast !== undefined) root.dataset.highContrast = String(p.highContrast);
    if (p.reduceMotion !== undefined) root.dataset.reduceMotion = String(p.reduceMotion);
    if (p.fontScalePercent !== undefined) {
      root.style.fontSize = p.fontScalePercent === 100 ? "" : `${p.fontScalePercent}%`;
    }
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, prefs);
}

/**
 * Pravidlo 10: Stavy komponent a preference
 * (brand/docs/interface/principles.md, feedback.md, review.md).
 * Ověřuje, že po ustálení stránky nezůstaly viset skeletony, že stavové štítky nespoléhají
 * jen na barvu (mají text nebo ikonu + přístupný název) a že stránka má nenulový obsah.
 */
export async function auditStatesPrefs(
  page: Page,
  options: { allowSkeletons?: boolean } = {},
): Promise<RuleAuditResult> {
  return page.evaluate(
    ({ allowSkeletons }) => {
      const findings: AuditFinding[] = [];
      const measured = new Set<Element>();
      let checked = 0;

      const describe = (el: Element): string => {
        const path: string[] = [];
        for (let node: Element | null = el; node && path.length < 4; node = node.parentElement) {
          const index = node.parentElement
            ? Array.from(node.parentElement.children).indexOf(node) + 1
            : 1;
          path.unshift(
            `${node.localName}${node.classList[0] ? `.${node.classList[0]}` : ""}:nth-child(${index})`,
          );
        }
        return path.join(" > ");
      };

      const isVisible = (el: Element): boolean => {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0")
          return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 0.5 && rect.height > 0.5;
      };

      // 1. Zaseklé skeletony (mimo záměrné placeholder buňky průměru v klasifikaci a skeletonové fixtures)
      if (!allowSkeletons) {
        const skeletons = [
          ...document.querySelectorAll(".ui-skeleton:not(.grading-average-cell *)"),
        ].filter(isVisible);
        checked++;
        if (skeletons.length > 0) {
          for (const skel of skeletons.slice(0, 3)) {
            measured.add(skel);
            findings.push({
              rule: "states-prefs",
              code: "stuck-skeleton",
              severity: "error",
              selector: describe(skel),
              message: `Po načtení obrazovky zůstal viditelný načítací skeleton (celkem ${skeletons.length})`,
            });
          }
        }
      }

      // 2. Stavové štítky nespoléhají jen na barvu (musí mít viditelný text nebo přístupný název)
      for (const badge of document.querySelectorAll(".ui-badge")) {
        if (!isVisible(badge)) continue;
        measured.add(badge);
        checked++;
        const text = badge.textContent?.trim() ?? "";
        const aria = badge.getAttribute("aria-label")?.trim() ?? "";
        if (!text && !aria) {
          findings.push({
            rule: "states-prefs",
            code: "color-only-status-badge",
            severity: "error",
            selector: describe(badge),
            message:
              "Štítek .ui-badge nemá viditelný text ani aria-label (význam nesmí stát jen na barvě)",
          });
        }
      }

      // 3. Hlavní oblast má skutečný obsah
      const main = document.querySelector("main") ?? document.body;
      measured.add(main);
      checked++;
      if (!(main.textContent?.trim().length ?? 0)) {
        findings.push({
          rule: "states-prefs",
          code: "empty-main-region",
          severity: "error",
          selector: describe(main),
          message: "Hlavní oblast stránky neobsahuje žádný textový obsah",
        });
      }

      return {
        rule: "states-prefs" as const,
        checked,
        elements: measured.size,
        findings,
      };
    },
    { allowSkeletons: options.allowSkeletons ?? false },
  );
}
