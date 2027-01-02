import type { Page } from "@playwright/test";
import type { AuditFinding, RuleAuditResult } from "./types";

/**
 * Pravidlo 3: Vizuální a typografická hierarchie
 * (brand/docs/interface/principles.md, foundations.md, controls.md, layout.md).
 * Kontroluje h1, posloupnost nadpisů bez přeskakování, monotónní velikosti písma,
 * viditelné popisy stránek, max. 1 primární akci na pracovní ploše a jednotnou výšku v řádku.
 */
export async function auditHierarchy(
  page: Page,
  options: { requireSingleH1?: boolean } = {},
): Promise<RuleAuditResult> {
  return page.evaluate(
    ({ requireSingleH1 }) => {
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
        if (
          el.closest(
            "[inert], [aria-hidden='true'], .sr-only, .visually-hidden, details:not([open]) > :not(summary)",
          )
        )
          return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 1 && rect.height > 1;
      };

      // Určíme aktivní rozsah: otevřený modální dialog nebo hlavní dokument
      const openDialog = [...document.querySelectorAll("dialog[open], [role='dialog']")].find(
        isVisible,
      );
      const scopeRoot: Element = openDialog ?? document.querySelector("main") ?? document.body;

      // 1. Struktura a hierarchie nadpisů (včetně přístupného <h1 class="sr-only"> z ModuleLayout)
      const isAccessibleHeading = (el: Element): boolean => {
        if (el.closest("[inert], [aria-hidden='true'], details:not([open]) > :not(summary)"))
          return false;
        const style = getComputedStyle(el);
        return style.display !== "none" && style.visibility !== "hidden";
      };
      const allAccessibleHeadings = [
        ...scopeRoot.querySelectorAll("h1, h2, h3, h4, h5, h6"),
      ].filter(isAccessibleHeading);
      const headings = allAccessibleHeadings.filter(isVisible);
      const h1s = allAccessibleHeadings.filter((h) => h.tagName === "H1");
      if (requireSingleH1 && !openDialog) {
        measured.add(scopeRoot);
        checked++;
        if (h1s.length !== 1) {
          findings.push({
            rule: "hierarchy",
            code: h1s.length === 0 ? "missing-h1" : "multiple-h1",
            severity: "error",
            selector: describe(scopeRoot),
            message: `Očekáván právě 1 přístupný <h1>, nalezeno ${h1s.length}`,
            measured: String(h1s.length),
            expected: "1",
          });
        }
      }

      // Žádné přeskočené úrovně (např. h1 -> h3 bez h2), respektuje kořenový h1 (i sr-only)
      let previousLevel = h1s.length > 0 ? 1 : 0;
      const minSizeByLevel = new Map<number, number>();
      const maxSizeByLevel = new Map<number, number>();
      const bodySize = Number.parseFloat(getComputedStyle(document.body).fontSize) || 16;

      for (const heading of headings) {
        const level = Number.parseInt(heading.tagName.slice(1), 10);
        const size = Number.parseFloat(getComputedStyle(heading).fontSize);
        measured.add(heading);
        checked++;

        if (previousLevel > 0 && level > previousLevel + 1) {
          findings.push({
            rule: "hierarchy",
            code: "skipped-heading-level",
            severity: "error",
            selector: describe(heading),
            message: `Přeskočená úroveň nadpisu: h${previousLevel} → h${level} („${heading.textContent?.trim().slice(0, 40) ?? ""}“)`,
            measured: `h${level}`,
            expected: `<= h${previousLevel + 1}`,
          });
        }
        previousLevel = level;

        if (level <= 2 && size < bodySize - 0.5) {
          findings.push({
            rule: "hierarchy",
            code: "heading-smaller-than-body",
            severity: "error",
            selector: describe(heading),
            message: `Nadpis h${level} (${size.toFixed(1)}px) je menší než základní text (${bodySize.toFixed(1)}px)`,
            measured: `${size.toFixed(1)}px`,
            expected: `>= ${bodySize.toFixed(1)}px`,
          });
        }

        minSizeByLevel.set(level, Math.min(minSizeByLevel.get(level) ?? Infinity, size));
        maxSizeByLevel.set(level, Math.max(maxSizeByLevel.get(level) ?? 0, size));
      }

      // Monotónní typografická škála (h1 >= h2 >= h3)
      for (const [higher, lower] of [
        [1, 2],
        [2, 3],
      ] as const) {
        const hiMin = minSizeByLevel.get(higher);
        const loMax = maxSizeByLevel.get(lower);
        if (hiMin !== undefined && loMax !== undefined) {
          checked++;
          if (hiMin + 0.5 < loMax) {
            findings.push({
              rule: "hierarchy",
              code: `inverted-heading-scale-h${higher}-h${lower}`,
              severity: "error",
              selector: describe(scopeRoot),
              message: `Obrácená typografická hierarchie: h${higher} (${hiMin.toFixed(1)}px) < h${lower} (${loMax.toFixed(1)}px)`,
              measured: `h${higher}=${hiMin.toFixed(1)}px, h${lower}=${loMax.toFixed(1)}px`,
              expected: `h${higher} >= h${lower}`,
            });
          }
        }
      }

      // 2. Popis pod každým page nadpisem uvnitř přihlášeného modulu (brand/docs/interface/layout.md)
      // Veřejná přihlašovací karta (.login-panel) má záměrně strohý titulek (principles.md).
      for (const header of scopeRoot.querySelectorAll<HTMLElement>(
        ".module-layout-content .panel-header[data-variant=page] > .panel-header-copy",
      )) {
        if (!isVisible(header)) continue;
        const title = header.querySelector(":scope > :is(h1,h2,h3,h4,h5,h6)")?.textContent?.trim();
        const description = header.querySelector<HTMLElement>(":scope > .panel-description");
        if (!title || description?.querySelector(".ui-skeleton")) continue;
        measured.add(header);
        checked++;
        if (
          !description ||
          !isVisible(description) ||
          !description.innerText.trim() ||
          description.innerText.trim() === title
        ) {
          findings.push({
            rule: "hierarchy",
            code: "missing-page-description",
            severity: "error",
            selector: describe(header),
            message: `Chybějící nebo duplicitní popis pod nadpisem stránky: „${title}“`,
          });
        }
      }

      // 3. Nejvíce jedno primární akcentové tlačítko v rámci jedné pracovní plochy / dialogu
      const primaries = [
        ...scopeRoot.querySelectorAll(
          'button.ui-button[data-variant="primary"], a.ui-button[data-variant="primary"]',
        ),
      ].filter(
        (el) => isVisible(el) && (openDialog ? true : !el.closest("dialog, [role='dialog']")),
      );
      measured.add(scopeRoot);
      checked++;
      if (primaries.length > 1) {
        findings.push({
          rule: "hierarchy",
          code: "multiple-primary-actions",
          severity: "error",
          selector: describe(scopeRoot),
          message: `Na jedné pracovní ploše je ${primaries.length} primárních tlačítek (max. 1): ${primaries.map((p) => p.textContent?.trim()).join(", ")}`,
          measured: String(primaries.length),
          expected: "<= 1",
        });
      }

      // 4. Jednotná výška ovladačů na jednom řádku v toolbaru nebo skupině akcí
      for (const row of scopeRoot.querySelectorAll(
        ".ui-panel-toolbar, .ui-filter-surface, .ui-field-actions, .ui-form-actions, .dialog-actions",
      )) {
        if (!isVisible(row)) continue;
        const controls = [
          ...row.querySelectorAll(
            ":scope > .ui-button, :scope > .ui-control, :scope > .ui-field > .ui-field-body > .ui-control, :scope > .ui-field > .ui-field-body > .ui-select-control",
          ),
        ].filter(isVisible);
        if (controls.length < 2) continue;

        // Seskupíme podle vizuálního řádku (top souřadnice ±6px)
        const lines: { top: number; height: number; el: Element }[][] = [];
        for (const control of controls) {
          const rect = control.getBoundingClientRect();
          const existing = lines.find((line) => Math.abs((line[0]?.top ?? 0) - rect.top) <= 6);
          if (existing) existing.push({ top: rect.top, height: rect.height, el: control });
          else lines.push([{ top: rect.top, height: rect.height, el: control }]);
        }

        for (const line of lines) {
          if (line.length < 2) continue;
          const heights = line.map((item) => item.height);
          const diff = Math.max(...heights) - Math.min(...heights);
          measured.add(row);
          checked++;
          if (diff > 1.5) {
            findings.push({
              rule: "hierarchy",
              code: "mismatched-row-control-height",
              severity: "error",
              selector: describe(row),
              message: `Ovladače v jedné řádce mají rozdílnou výšku (${Math.min(...heights).toFixed(1)}px vs ${Math.max(...heights).toFixed(1)}px)`,
              measured: `${diff.toFixed(1)}px diff`,
              expected: "<= 1.5px",
            });
          }
        }
      }

      return {
        rule: "hierarchy" as const,
        checked,
        elements: measured.size,
        findings,
      };
    },
    { requireSingleH1: options.requireSingleH1 ?? false },
  );
}
