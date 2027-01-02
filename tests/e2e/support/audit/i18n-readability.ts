import type { Page } from "@playwright/test";
import type { AuditFinding, RuleAuditResult } from "./types";

/**
 * Pravidlo 9: Lokalizace, větná kapitalizace a čitelnost při zvětšení
 * (WCAG 1.4.4, 1.4.12, brand/docs/interface/foundations.md).
 * Odhalí uniklé překladové klíče, undefined/NaN v textu, zakázaný text-transform: capitalize
 * a volitelně ověří odolnost rozložení při 200% písmu a WCAG 1.4.12 text-spacingu.
 */
export async function auditI18nReadability(
  page: Page,
  options: { checkTextZoom?: boolean } = {},
): Promise<RuleAuditResult> {
  const base = await page.evaluate(() => {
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

    const namespaces =
      /^(common|core|account|auth|shell|school|rooms|timetable|classbook|calendar|grading|assignments|communication|forms|reservations|notifications|library):[a-zA-Z0-9_.-]+$/;
    const badInterpolation = /\{\{[^}]+\}\}|\[object Object\]/;
    const rawUndefined = /(?:^|\s)(undefined|NaN)(?:\s|$)/;

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seenEl = new Set<Element>();

    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim();
      const el = walker.currentNode.parentElement;
      if (!text || !el) continue;
      if (el.closest("script, style, pre, code, kbd, samp, [aria-hidden='true']")) continue;
      if (!el.getClientRects().length) continue;
      const style = getComputedStyle(el);
      if (style.visibility !== "visible" || style.display === "none") continue;

      measured.add(el);
      checked++;

      if (namespaces.test(text)) {
        findings.push({
          rule: "i18n-readability",
          code: "untranslated-i18n-key",
          severity: "error",
          selector: describe(el),
          message: `Nepřeložený i18n klíč v rozhraní: „${text}“`,
        });
      } else if (badInterpolation.test(text)) {
        findings.push({
          rule: "i18n-readability",
          code: "broken-interpolation",
          severity: "error",
          selector: describe(el),
          message: `Rozbitá interpolace v textu: „${text.slice(0, 60)}“`,
        });
      } else if (rawUndefined.test(text)) {
        findings.push({
          rule: "i18n-readability",
          code: "raw-undefined-or-nan",
          severity: "error",
          selector: describe(el),
          message: `Technická hodnota undefined/NaN v textu: „${text.slice(0, 60)}“`,
        });
      }

      if (!seenEl.has(el)) {
        seenEl.add(el);
        checked++;
        // Brand pravidlo: foundations.md zakazuje CSS text-transform: capitalize
        if (style.textTransform === "capitalize") {
          findings.push({
            rule: "i18n-readability",
            code: "forbidden-css-capitalize",
            severity: "error",
            selector: describe(el),
            message: `Zakázané CSS text-transform: capitalize (používej větnou kapitalizaci)`,
          });
        }
      }
    }

    return {
      rule: "i18n-readability" as const,
      checked,
      elements: measured.size,
      findings,
    };
  });

  if (!options.checkTextZoom) return base;

  // Volitelná kontrola 200% zvětšení písma (WCAG 1.4.4) + WCAG 1.4.12 Text Spacing (vždy vrátí původní stav)
  const zoomResult = await page.evaluate(async () => {
    const findings: AuditFinding[] = [];
    const root = document.documentElement;
    const prevFontSize = root.style.fontSize;
    let checked = 0;

    const raf = () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    try {
      // 1. 200% velikost písma
      root.style.fontSize = "200%";
      await raf();
      checked++;
      if (root.scrollWidth > root.clientWidth + 2) {
        findings.push({
          rule: "i18n-readability",
          code: "text-zoom-200-overflow",
          severity: "error",
          selector: "html",
          message: `Při 200% zvětšení písma přetéká stránka vodorovně (${root.scrollWidth}px > ${root.clientWidth}px)`,
          measured: `${root.scrollWidth}px`,
          expected: `<= ${root.clientWidth}px`,
        });
      }

      // 2. WCAG 1.4.12 Text Spacing (line-height 1.5, letter-spacing 0.12em, word-spacing 0.16em)
      root.style.fontSize = prevFontSize;
      const styleTag = document.createElement("style");
      styleTag.dataset.auditTextSpacing = "true";
      styleTag.textContent = `
        body, body * {
          line-height: 1.5 !important;
          letter-spacing: 0.12em !important;
          word-spacing: 0.16em !important;
        }
      `;
      document.head.append(styleTag);
      await raf();
      checked++;
      if (root.scrollWidth > root.clientWidth + 2) {
        findings.push({
          rule: "i18n-readability",
          code: "wcag-text-spacing-overflow",
          severity: "error",
          selector: "html",
          message: `Při WCAG 1.4.12 Text Spacing přetéká stránka vodorovně (${root.scrollWidth}px > ${root.clientWidth}px)`,
          measured: `${root.scrollWidth}px`,
          expected: `<= ${root.clientWidth}px`,
        });
      }
      styleTag.remove();
    } finally {
      root.style.fontSize = prevFontSize;
      document.querySelector("style[data-audit-text-spacing]")?.remove();
      await raf();
    }

    return { checked, findings };
  });

  return {
    rule: "i18n-readability",
    checked: base.checked + zoomResult.checked,
    elements: base.elements + 1,
    findings: [...base.findings, ...zoomResult.findings],
  };
}
