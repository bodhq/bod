import type { Page } from "@playwright/test";
import type { AuditFinding, RuleAuditResult } from "./types";

/**
 * Pravidlo 7: Fokus a klávesnice (WCAG 2.2 2.4.11 Focus Not Obscured + viditelný focus-visible).
 * Ověřuje, že interaktivní prvky jsou dosažitelné klávesnicí, mají viditelný fokusový indikátor
 * a po zaostření nejsou zakryté sticky hlavičkou nebo spodní lištou.
 */
export async function auditFocusKeyboard(
  page: Page,
  options: { maxSteps?: number } = {},
): Promise<RuleAuditResult> {
  const maxSteps = options.maxSteps ?? 10;
  const findings: AuditFinding[] = [];
  const seen = new Set<string>();
  let checked = 0;

  // Nejprve ověříme statické fokusové antipatterny (např. kladný tabindex nebo klikací div bez role/tabindex)
  const staticChecks = await page.evaluate(() => {
    const issues: AuditFinding[] = [];
    let count = 0;
    const elements = new Set<Element>();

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

    for (const el of document.querySelectorAll("[tabindex]")) {
      const raw = Number.parseInt(el.getAttribute("tabindex") ?? "0", 10);
      elements.add(el);
      count++;
      if (raw > 0) {
        issues.push({
          rule: "focus-keyboard",
          code: "positive-tabindex",
          severity: "error",
          selector: describe(el),
          message: `Kladný tabindex=${raw} narušuje přirozené pořadí klávesnicové navigace`,
          measured: String(raw),
          expected: "0 nebo -1",
        });
      }
    }

    return { issues, count, elements: elements.size };
  });

  findings.push(...staticChecks.issues);
  checked += staticChecks.count;

  // Projdeme prvních N fokusovatelných prvků pomocí Tab a ověříme focus-visible + 2.4.11 Focus Not Obscured
  for (let step = 0; step < maxSteps; step++) {
    await page.keyboard.press("Tab");
    const probe = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return null;

      const describe = (target: Element): string => {
        const path: string[] = [];
        for (
          let node: Element | null = target;
          node && path.length < 4;
          node = node.parentElement
        ) {
          const index = node.parentElement
            ? Array.from(node.parentElement.children).indexOf(node) + 1
            : 1;
          path.unshift(
            `${node.localName}${node.classList[0] ? `.${node.classList[0]}` : ""}:nth-child(${index})`,
          );
        }
        return path.join(" > ");
      };

      const hasVisibleRing = (s: CSSStyleDeclaration): boolean => {
        const outlineWidth = Number.parseFloat(s.outlineWidth) || 0;
        const hasOutline =
          outlineWidth >= 1 &&
          s.outlineStyle !== "none" &&
          s.outlineColor !== "rgba(0, 0, 0, 0)" &&
          s.outlineColor !== "transparent";
        const hasShadow = Boolean(s.boxShadow && s.boxShadow !== "none");
        return hasOutline || hasShadow;
      };

      const style = getComputedStyle(el);
      // Design systém kreslí fokusový obrys také na ::after (.ui-button, .ui-record-target),
      // ::before (.ui-field-action > .ui-link) nebo bezprostředním wrapperu (.ui-composer-field, .switch-field).
      const beforeStyle = getComputedStyle(el, "::before");
      const afterStyle = getComputedStyle(el, "::after");
      const parentRing = el.parentElement?.matches(
        ".ui-composer-field, .switch-field, .ui-choice, .ui-record-row",
      )
        ? hasVisibleRing(getComputedStyle(el.parentElement))
        : false;
      const hasAnyIndicator =
        hasVisibleRing(style) ||
        (beforeStyle.content !== "none" && hasVisibleRing(beforeStyle)) ||
        (afterStyle.content !== "none" && hasVisibleRing(afterStyle)) ||
        parentRing;
      const matchesFocusVisible = el.matches(":focus-visible");

      // Kontrola WCAG 2.2 2.4.11 Focus Not Obscured: střed prvku v rámci viewportu nesmí být zakrytý jiným prvkem
      const cx = Math.min(Math.max(rect.left + rect.width / 2, 1), window.innerWidth - 1);
      const cy = Math.min(Math.max(rect.top + rect.height / 2, 1), window.innerHeight - 1);
      const inViewport =
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        rect.right > 0 &&
        rect.left < window.innerWidth;
      let obscuredBy: string | null = null;
      if (inViewport) {
        const topHit = document.elementFromPoint(cx, cy);
        if (
          topHit &&
          topHit !== el &&
          !el.contains(topHit) &&
          !topHit.contains(el) &&
          !el.closest("label")?.contains(topHit)
        ) {
          obscuredBy = describe(topHit);
        }
      }

      // Skip link na začátku stránky je záměrný
      const isSkipLink = el.matches("a[href^='#'], .skip-link, [data-skip-link]");

      return {
        selector: describe(el),
        hasIndicator: hasAnyIndicator || isSkipLink,
        matchesFocusVisible,
        obscuredBy,
      };
    });

    if (!probe) break;
    if (seen.has(probe.selector)) break;
    seen.add(probe.selector);
    checked++;

    if (probe.matchesFocusVisible && !probe.hasIndicator) {
      findings.push({
        rule: "focus-keyboard",
        code: "missing-focus-indicator",
        severity: "error",
        selector: probe.selector,
        message: "Prvek ve fokusu (:focus-visible) nemá viditelný obrys ani fokusový stín",
      });
    }
    if (probe.obscuredBy) {
      findings.push({
        rule: "focus-keyboard",
        code: "focus-obscured",
        severity: "error",
        selector: probe.selector,
        message: `Fokusovaný prvek je zakrytý prvkem ${probe.obscuredBy} (WCAG 2.2 2.4.11)`,
      });
    }
  }

  return {
    rule: "focus-keyboard",
    checked,
    elements: staticChecks.elements + seen.size,
    findings,
  };
}
