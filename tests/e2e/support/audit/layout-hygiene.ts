import type { Page } from "@playwright/test";
import type { AuditFinding, RuleAuditResult } from "./types";

/**
 * Pravidlo 5: Čistota plochy, ořezy, dotykové cíle a kolize
 * (WCAG 2.2 2.5.8, brand/docs/interface/controls.md, lists.md, review.md).
 * Kontroluje horizontální overflow dokumentu i komponent, mrtvá prázdná místa
 * (např. prázdný .ui-form-feedback), dotykové cíle a překryvy sourozeneckých ovladačů.
 */
export async function auditLayoutHygiene(page: Page): Promise<RuleAuditResult> {
  return page.evaluate(() => {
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
      if (!(el instanceof HTMLElement)) return el.getClientRects().length > 0;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0")
        return false;
      if (el.closest("[inert], [aria-hidden='true'], .sr-only, .visually-hidden")) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0.5 && rect.height > 0.5;
    };

    // 1. Horizontální overflow dokumentu
    const root = document.documentElement;
    measured.add(root);
    checked++;
    if (root.scrollWidth > root.clientWidth + 1) {
      findings.push({
        rule: "layout-hygiene",
        code: "document-horizontal-overflow",
        severity: "error",
        selector: "html",
        message: `Horizontální přetečení dokumentu: ${root.scrollWidth}px > ${root.clientWidth}px`,
        measured: `${root.scrollWidth}px`,
        expected: `<= ${root.clientWidth}px`,
      });
    }

    // 2. Oříznutý text v nadpisech, tlačítkách, štítcích a popiscích polí
    for (const el of document.querySelectorAll(
      "h1, h2, h3, .ui-button, .ui-badge, .ui-field > label",
    )) {
      if (!isVisible(el)) continue;
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      // Přeskočíme vizuálně skryté sr-only prvky (1×1px s clip-path / clip)
      if (rect.width <= 2 && rect.height <= 2) continue;
      // Záměrná elipsa u dlouhých názvů v řádku/navigaci se kontroluje jen pokud je to hlavní nadpis nebo tlačítko
      const isEllipsized = style.textOverflow === "ellipsis" && style.whiteSpace === "nowrap";
      if (isEllipsized && !el.matches("h1, .ui-button")) continue;
      if (!["hidden", "clip"].includes(style.overflowX)) continue;
      measured.add(el);
      checked++;
      if (el.scrollWidth > el.clientWidth + 2) {
        findings.push({
          rule: "layout-hygiene",
          code: "clipped-element-text",
          severity: "error",
          selector: describe(el),
          message: `Oříznutý text („${el.textContent?.trim().slice(0, 40) ?? ""}“): scrollWidth ${el.scrollWidth}px > clientWidth ${el.clientWidth}px`,
          measured: `${el.scrollWidth}px`,
          expected: `<= ${el.clientWidth}px`,
        });
      }
    }

    // 3. Mrtvé prázdné bloky (např. prázdný .ui-form-feedback nebo prázdný toolbar zabírající výšku)
    for (const el of document.querySelectorAll(
      ".ui-form-feedback, .ui-panel-toolbar, .panel-header",
    )) {
      if (!isVisible(el)) continue;
      const hasVisibleChild = [...el.children].some((child) => {
        const rect = child.getBoundingClientRect();
        return (
          rect.width > 0.5 && rect.height > 0.5 && getComputedStyle(child).visibility !== "hidden"
        );
      });
      const text = el.textContent?.trim() ?? "";
      measured.add(el);
      checked++;
      if (!text && !hasVisibleChild && el.getBoundingClientRect().height > 2) {
        findings.push({
          rule: "layout-hygiene",
          code: "empty-dead-space",
          severity: "error",
          selector: describe(el),
          message: `Prázdný kontejner rezervuje ${el.getBoundingClientRect().height.toFixed(1)}px prázdného místa`,
          measured: `${el.getBoundingClientRect().height.toFixed(1)}px`,
          expected: "<= 2px",
        });
      }
    }

    // 4. Dotykové cíle (WCAG 2.2 2.5.8 >= 24px vždy; brand >= 44px pro samostatné ovladače / mobil)
    const isMobile = window.innerWidth <= 767;
    const interactive = [
      ...document.querySelectorAll(
        'button, a[href], input:not([type=hidden],[type=checkbox],[type=radio]), select, [role="tab"], [role="menuitem"], [role="option"]',
      ),
    ].filter(isVisible);

    for (const el of interactive) {
      const style = getComputedStyle(el);
      // Inline textový odkaz v odstavci (WCAG 2.5.8 výjimka "Inline")
      if (el.tagName === "A" && style.display === "inline") continue;
      // Stretched-link vzor (.ui-record-target::after pokrývá celý klikací řádek .ui-record-row / tr)
      let rect = el.getBoundingClientRect();
      if (el.matches(".ui-record-target")) {
        const afterStyle = getComputedStyle(el, "::after");
        const row = el.closest(".ui-record-row, tr");
        if (row && afterStyle.position === "absolute" && afterStyle.content !== "none") {
          rect = row.getBoundingClientRect();
        }
      }
      const minBrand = isMobile
        ? 44
        : el.matches(".ui-control, .ui-button:not([data-size='inline']), .nav-link")
          ? 44
          : 24;
      measured.add(el);
      checked++;
      if (rect.height < minBrand - 0.5 || rect.width < 24 - 0.5) {
        findings.push({
          rule: "layout-hygiene",
          code:
            rect.height < 23.5 || rect.width < 23.5 ? "touch-target-wcag" : "touch-target-brand",
          severity: "error",
          selector: describe(el),
          message: `Malý dotykový cíl ${rect.width.toFixed(1)}×${rect.height.toFixed(1)}px (minimum ${minBrand}px výšky)`,
          measured: `${rect.width.toFixed(1)}×${rect.height.toFixed(1)}px`,
          expected: `>= 24×${minBrand}px`,
        });
      }
    }

    // 5. Překryvy (kolize) sourozeneckých interaktivních prvků
    const byParent = new Map<Element, { el: Element; rect: DOMRect }[]>();
    for (const el of interactive) {
      const parent = el.parentElement;
      if (!parent) continue;
      const pos = getComputedStyle(el).position;
      if (pos === "fixed" || pos === "sticky" || pos === "absolute") continue;
      const list = byParent.get(parent) ?? [];
      list.push({ el, rect: el.getBoundingClientRect() });
      byParent.set(parent, list);
    }
    for (const siblings of byParent.values()) {
      if (siblings.length < 2) continue;
      for (let i = 0; i < siblings.length; i++) {
        const a = siblings[i];
        if (!a) continue;
        for (let j = i + 1; j < siblings.length; j++) {
          const b = siblings[j];
          if (!b) continue;
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          const overlapX =
            Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
          const overlapY =
            Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
          checked++;
          if (overlapX > 2 && overlapY > 2) {
            measured.add(a.el);
            measured.add(b.el);
            findings.push({
              rule: "layout-hygiene",
              code: "sibling-overlap",
              severity: "error",
              selector: `${describe(a.el)} <> ${describe(b.el)}`,
              message: `Překryv interaktivních prvků o ${overlapX.toFixed(1)}×${overlapY.toFixed(1)}px`,
              measured: `${overlapX.toFixed(1)}×${overlapY.toFixed(1)}px`,
              expected: "0px",
            });
          }
        }
      }
    }

    return {
      rule: "layout-hygiene" as const,
      checked,
      elements: measured.size,
      findings,
    };
  });
}
