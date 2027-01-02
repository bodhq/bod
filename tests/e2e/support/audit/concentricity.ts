import type { Page } from "@playwright/test";
import type { AuditFinding, RuleAuditResult } from "./types";

/**
 * Pravidlo 2: Soustřednost rohů (brand/docs/interface/principles.md, foundations.md, controls.md).
 * Obecný geometrický výpočet pro jakýkoliv viditelný zaoblený prvek v rohu zaobleného rodičovského
 * povrchu: R_outer ≈ R_inner + inset (kde inset mezi vnějšími hranami již obsahuje padding + border).
 */
export async function auditConcentricity(page: Page): Promise<RuleAuditResult> {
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

    const isTransparent = (color: string): boolean =>
      !color ||
      color === "transparent" ||
      color === "rgba(0, 0, 0, 0)" ||
      /^rgba\([^)]+,\s*0(?:\.0+)?\)$/.test(color);

    const hasVisibleBox = (style: CSSStyleDeclaration): boolean => {
      if (!isTransparent(style.backgroundColor)) return true;
      if (style.backgroundImage !== "none") return true;
      const borderWidth = Math.max(
        Number.parseFloat(style.borderTopWidth) || 0,
        Number.parseFloat(style.borderLeftWidth) || 0,
      );
      if (
        borderWidth > 0 &&
        style.borderTopStyle !== "none" &&
        !isTransparent(style.borderTopColor)
      )
        return true;
      if (style.boxShadow && style.boxShadow !== "none") return true;
      return false;
    };

    const cornerRadius = (
      style: CSSStyleDeclaration,
      corner: "TopLeft" | "TopRight" | "BottomLeft" | "BottomRight",
      rect: DOMRect,
    ): number => {
      const raw = Number.parseFloat(style[`border${corner}Radius`]) || 0;
      return Math.min(raw, rect.width / 2, rect.height / 2);
    };

    // Významové tvary (kruhové indikátory, avatary, zaškrtávací pole, přepínače, datové značky, štítky)
    // mají podle foundations.md vlastní významový tvar.
    const isExemptShape = (el: Element, rect: DOMRect, radius: number): boolean => {
      if (
        el.matches(
          "input[type=checkbox], input[type=radio], .ui-badge, .ui-count-indicator, .ui-avatar, .ui-switch, .ui-switch *, .ui-slider, .ui-slider *, .visual-dots *, [data-chart], [data-chart] *, .ui-skeleton, .ui-skeleton *, .step-progress-number, svg, svg *",
        )
      )
        return true;
      // Malý kruhový indikátor nebo avatar (ne plnohodnotné tlačítko s textem)
      const isCircular =
        Math.abs(rect.width - rect.height) <= 1.5 &&
        radius >= Math.min(rect.width, rect.height) / 2 - 1;
      if (isCircular && rect.width < 40) return true;
      return false;
    };

    // Zaoblené vnější povrchy v design systému + obecné zaoblené dialogy/panely/nabídky
    const outerSelector = [
      ".ui-panel",
      ".ui-panel-toolbar",
      ".ui-plain-list",
      ".ui-group-list",
      ".record-list",
      ".ui-select-popup",
      ".ui-popover",
      ".ui-control-surface",
      ".ui-filter-surface",
      ".ui-choice-group[data-segmented]",
      ".responsive-navigation-links",
      ".app-sidebar",
      ".dialog-content",
      "dialog[open]",
      "[role=dialog]",
      "[role=menu]",
      "[role=listbox]",
    ].join(", ");

    const innerSelector = [
      ".ui-panel",
      ".ui-detail-list",
      ".ui-control",
      ".ui-button",
      ".ui-select-control",
      ".ui-select-option",
      ".ui-choice > span",
      ".ui-choice-group[data-segmented]",
      ".ui-record-row",
      ".nav-link",
      ".sidebar-toggle",
      ".ui-search-trigger",
      "input:not([type=hidden],[type=checkbox],[type=radio])",
      "select",
      "textarea",
      "button",
    ].join(", ");

    const corners = [
      {
        name: "TopLeft" as const,
        dx: (o: DOMRect, i: DOMRect) => i.left - o.left,
        dy: (o: DOMRect, i: DOMRect) => i.top - o.top,
      },
      {
        name: "TopRight" as const,
        dx: (o: DOMRect, i: DOMRect) => o.right - i.right,
        dy: (o: DOMRect, i: DOMRect) => i.top - o.top,
      },
      {
        name: "BottomLeft" as const,
        dx: (o: DOMRect, i: DOMRect) => i.left - o.left,
        dy: (o: DOMRect, i: DOMRect) => o.bottom - i.bottom,
      },
      {
        name: "BottomRight" as const,
        dx: (o: DOMRect, i: DOMRect) => o.right - i.right,
        dy: (o: DOMRect, i: DOMRect) => o.bottom - i.bottom,
      },
    ];

    const seenPairs = new Set<string>();

    for (const outer of document.querySelectorAll(outerSelector)) {
      const outerRect = outer.getBoundingClientRect();
      if (outerRect.width < 24 || outerRect.height < 24) continue;
      const outerStyle = getComputedStyle(outer);
      if (outerStyle.visibility !== "visible" || !hasVisibleBox(outerStyle)) continue;

      for (const inner of outer.querySelectorAll(innerSelector)) {
        if (inner === outer) continue;
        // Pouze nejbližší zaoblený rodičovský povrch (aby se nekontrolovalo přes více vrstev)
        const nearestOuter = inner.parentElement?.closest(outerSelector);
        if (nearestOuter !== outer) continue;

        const innerRect = inner.getBoundingClientRect();
        if (innerRect.width < 16 || innerRect.height < 16) continue;
        const innerStyle = getComputedStyle(inner);
        if (innerStyle.visibility !== "visible" || !hasVisibleBox(innerStyle)) continue;

        for (const corner of corners) {
          const outerR = cornerRadius(outerStyle, corner.name, outerRect);
          const innerR = cornerRadius(innerStyle, corner.name, innerRect);
          if (outerR < 4 || innerR < 2) continue;
          if (isExemptShape(inner, innerRect, innerR)) continue;

          const dx = corner.dx(outerRect, innerRect);
          const dy = corner.dy(outerRect, innerRect);
          // Prvek musí ležet uvnitř rohu rodiče a mít kladné odsazení
          if (dx < -0.5 || dy < -0.5) continue;
          // Musí být skutečně v daném rohu (ne hluboko uprostřed panelu)
          const maxInset = Math.max(dx, dy);
          if (maxInset > outerR + 6 || maxInset > 36) continue;

          // Zkontrolujeme, zda mezi outer a inner v tomto rohu neleží jiný odstup (např. jiný sourozenec)
          if (Math.abs(dx - dy) > 2) {
            // Asymetrický roh (např. input pod nadpisem má dx=16, dy=64 — sem se nedostane;
            // ale zavírací tlačítko v horním rohu dialogu s dx=12, dy=16 je skutečná odchylka)
            if (
              maxInset <= 24 &&
              Math.min(dx, dy) >= 2 &&
              inner.matches(".dialog-close, .sidebar-toggle")
            ) {
              measured.add(outer);
              measured.add(inner);
              checked++;
              findings.push({
                rule: "concentricity",
                code: `asymmetric-corner-inset-${corner.name.toLowerCase()}`,
                severity: "error",
                selector: `${describe(outer)} > ${describe(inner)}`,
                message: `Roh ${corner.name} má nesymetrické odsazení dx=${dx.toFixed(1)}px vs dy=${dy.toFixed(1)}px`,
                measured: `${dx.toFixed(1)}px / ${dy.toFixed(1)}px`,
                expected: "dx ≈ dy (±2px)",
              });
            }
            continue;
          }

          const pairKey = `${describe(outer)}::${describe(inner)}::${corner.name}`;
          if (seenPairs.has(pairKey)) continue;
          seenPairs.add(pairKey);

          const inset = (dx + dy) / 2;
          // Pokud prvek těsně přiléhá na hranu (inset ≈ 0, např. flush řádek), poloměry mají být stejné
          const expectedOuterR = innerR + inset;
          // V round režimu u velmi velkých karet může být outer omezen maximálním tokenem --radius-overlay / --radius-panel;
          // soustřednost vyžaduje shodu v toleranci ±1.5px.
          measured.add(outer);
          measured.add(inner);
          checked++;

          if (Math.abs(outerR - expectedOuterR) > 1.5) {
            findings.push({
              rule: "concentricity",
              code: `non-concentric-${corner.name.toLowerCase()}`,
              severity: "error",
              selector: `${describe(outer)} > ${describe(inner)}`,
              message: `Nesoustředný roh ${corner.name}: vnější ${outerR.toFixed(1)}px != vnitřní ${innerR.toFixed(1)}px + odsazení ${inset.toFixed(1)}px (očekáváno ${expectedOuterR.toFixed(1)}px)`,
              measured: `${outerR.toFixed(1)}px`,
              expected: `${expectedOuterR.toFixed(1)}px`,
            });
          }
        }
      }
    }

    return {
      rule: "concentricity" as const,
      checked,
      elements: measured.size,
      findings,
    };
  });
}
