import type { Page } from "@playwright/test";
import type { AuditFinding, RuleAuditResult } from "./types";

/**
 * Pravidlo 4: Tokeny, typografie, barvy, obrysy a ikony
 * (brand/docs/interface/foundations.md, controls.md).
 * Ověřuje tokenové velikosti/řezy/písmo/barvy textu, zákaz zdvojeného obrysu,
 * čtvercový poměr Lucide ikon, zdravé obrázky a nezkolabované grafy.
 */
export async function auditBrandTokens(page: Page): Promise<RuleAuditResult> {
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

    const probe = document.createElement("span");
    probe.style.cssText =
      "position:absolute;visibility:hidden;pointer-events:none;padding:0;border:0";
    const token = (el: Element, name: string): number => {
      const raw = getComputedStyle(el).getPropertyValue(name).trim();
      if (!raw) return Number.NaN;
      if (/^[0-9.]+px$/.test(raw)) return Number.parseFloat(raw);
      probe.style.width = `var(${name})`;
      el.append(probe);
      const value = Number.parseFloat(getComputedStyle(probe).width);
      probe.remove();
      return value;
    };

    const root = getComputedStyle(document.documentElement);

    // 1. Povolené velikosti písma, řezy, rodina a paleta z :root
    const sizes = [
      "caption",
      "navigation",
      "body",
      "emphasis",
      "section",
      "title",
      "page",
      "display",
      "hero",
    ]
      .map((name) => token(document.body, `--bod-type-${name}`))
      .filter(Number.isFinite);
    const labelSize = token(document.body, "--type-group-label");
    if (Number.isFinite(labelSize)) sizes.push(labelSize);

    const fluid: CSSStyleRule[] = [];
    const collect = (list: CSSRuleList) => {
      for (const rule of list) {
        if (rule instanceof CSSGroupingRule) collect(rule.cssRules);
        if (
          rule instanceof CSSStyleRule &&
          /^(clamp|min|max)\(/.test(rule.style.fontSize) &&
          rule.style.fontSize.includes("var(--")
        )
          fluid.push(rule);
      }
    };
    for (const sheet of document.styleSheets) {
      try {
        if (!sheet.href || new URL(sheet.href).origin === location.origin) collect(sheet.cssRules);
      } catch {
        // cizí stylesheet nelze číst
      }
    }
    const isFluidSize = (el: Element, actual: number): boolean => {
      for (const rule of fluid) {
        if (!el.matches(rule.selectorText) || !el.parentElement) continue;
        probe.style.fontSize = rule.style.fontSize;
        el.parentElement.append(probe);
        const size = Number.parseFloat(getComputedStyle(probe).fontSize);
        probe.remove();
        probe.style.removeProperty("font-size");
        if (Math.abs(actual - size) < 0.05) return true;
      }
      return false;
    };

    const weights = ["regular", "medium", "semibold", "strong", "bold"]
      .map((name) => Number.parseFloat(root.getPropertyValue(`--bod-type-${name}`)))
      .filter(Number.isFinite);

    const palette = new Set<string>();
    const swatches = document.createElement("div");
    swatches.style.cssText = "position:fixed;visibility:hidden;pointer-events:none";
    for (const key of Array.from(root)) {
      if (!key.startsWith("--")) continue;
      const value = root.getPropertyValue(key).trim();
      if (!CSS.supports("color", value) || value === "currentColor") continue;
      const swatch = document.createElement("span");
      swatch.style.color = value;
      swatches.append(swatch);
    }
    document.body.append(swatches);
    for (const swatch of swatches.children) palette.add(getComputedStyle(swatch).color);
    swatches.remove();

    const family = getComputedStyle(document.body).fontFamily;
    const textElements = new Set<Element>(
      document.querySelectorAll(
        "input:not([type=hidden],[type=checkbox],[type=radio]),textarea,select",
      ),
    );
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement;
      if (el && walker.currentNode.textContent?.trim()) textElements.add(el);
    }

    for (const el of textElements) {
      if (!el.getClientRects().length) continue;
      const style = getComputedStyle(el);
      if (style.visibility !== "visible" || el.closest("pre,code,kbd,samp")) continue;

      if (sizes.length) {
        const actual = Number.parseFloat(style.fontSize);
        const nearest = sizes.reduce((a, b) =>
          Math.abs(a - actual) < Math.abs(b - actual) ? a : b,
        );
        measured.add(el);
        checked++;
        if (Math.abs(actual - nearest) > 0.5 && !isFluidSize(el, actual)) {
          findings.push({
            rule: "brand-tokens",
            code: "off-scale-font-size",
            severity: "error",
            selector: describe(el),
            message: `Velikost písma ${actual.toFixed(2)}px není na tokenové škále (nejblíže ${nearest}px)`,
            measured: `${actual.toFixed(2)}px`,
            expected: `${nearest}px`,
          });
        }

        measured.add(el);
        checked++;
        if (style.fontFamily !== family) {
          findings.push({
            rule: "brand-tokens",
            code: "off-brand-font-family",
            severity: "error",
            selector: describe(el),
            message: `Nepovolené písmo: ${style.fontFamily}`,
            measured: style.fontFamily,
            expected: family,
          });
        }
      }

      if (weights.length) {
        const actual = Number.parseFloat(style.fontWeight);
        const nearest = weights.reduce((a, b) =>
          Math.abs(a - actual) < Math.abs(b - actual) ? a : b,
        );
        measured.add(el);
        checked++;
        if (Math.abs(actual - nearest) > 0.5) {
          findings.push({
            rule: "brand-tokens",
            code: "off-scale-font-weight",
            severity: "error",
            selector: describe(el),
            message: `Řez písma ${actual} není v tokenové škále (nejblíže ${nearest})`,
            measured: String(actual),
            expected: String(nearest),
          });
        }
      }

      if (palette.size) {
        measured.add(el);
        checked++;
        if (!palette.has(style.color)) {
          findings.push({
            rule: "brand-tokens",
            code: "off-brand-text-color",
            severity: "error",
            selector: describe(el),
            message: `Barva textu ${style.color} nepochází z tokenů :root`,
            measured: style.color,
          });
        }
      }
    }

    // 2. Zákaz zdvojeného 1px obrysu (border + inset 0 0 0 1px box-shadow)
    const isOpaque = (color: string) =>
      Boolean(color) &&
      color !== "transparent" &&
      color !== "rgba(0, 0, 0, 0)" &&
      !/^rgba\([^)]+,\s*0(?:\.0+)?\)$/.test(color);
    for (const surface of document.querySelectorAll(
      ".ui-panel, .ui-popover, .ui-select-popup, dialog[open], .app-sidebar",
    )) {
      if (!surface.getClientRects().length) continue;
      const style = getComputedStyle(surface);
      if (style.visibility !== "visible") continue;
      const hasBorder =
        Number.parseFloat(style.borderTopWidth) >= 1 &&
        style.borderTopStyle !== "none" &&
        isOpaque(style.borderTopColor);
      const hasInsetOutline =
        style.boxShadow !== "none" &&
        /(?:inset\s+0px\s+0px\s+0px\s+1px|0px\s+0px\s+0px\s+1px\s+inset)/.test(style.boxShadow);
      measured.add(surface);
      checked++;
      if (hasBorder && hasInsetOutline) {
        findings.push({
          rule: "brand-tokens",
          code: "double-surface-outline",
          severity: "error",
          selector: describe(surface),
          message: "Plocha kombinuje viditelný border i inset 1px stín (zdvojený lem)",
        });
      }
    }

    // 3. Lucide ikony: nenulový čtvercový výřez
    for (const icon of document.querySelectorAll("svg.lucide")) {
      if (!icon.getClientRects().length || getComputedStyle(icon).visibility !== "visible")
        continue;
      const rect = icon.getBoundingClientRect();
      measured.add(icon);
      checked++;
      if (rect.width < 8 || rect.height < 8 || Math.abs(rect.width - rect.height) > 1) {
        findings.push({
          rule: "brand-tokens",
          code: "distorted-icon",
          severity: "error",
          selector: describe(icon),
          message: `Ikona Lucide má deformovaný rozměr ${rect.width.toFixed(1)}×${rect.height.toFixed(1)}px`,
          measured: `${rect.width.toFixed(1)}×${rect.height.toFixed(1)}`,
          expected: "čtverec >= 8px",
        });
      }
    }

    // 4. Rozbité obrázky a zkolabované grafy
    for (const img of document.querySelectorAll("img")) {
      if (!img.getClientRects().length || getComputedStyle(img).visibility !== "visible") continue;
      const rect = img.getBoundingClientRect();
      const inViewport = rect.bottom >= 0 && rect.top <= window.innerHeight;
      // Obrázek s loading="lazy" mimo viewport prohlížeč záměrně ještě nestáhl
      if (img.loading === "lazy" && !img.complete && !inViewport) continue;
      measured.add(img);
      checked++;
      // Skutečně rozbitý obrázek: prohlížeč dokončil stahování (complete), ale naturalWidth je 0
      if (img.complete && img.naturalWidth === 0) {
        findings.push({
          rule: "brand-tokens",
          code: "broken-image",
          severity: "error",
          selector: describe(img),
          message: `Obrázek se nenačetl (${img.getAttribute("src") ?? "bez src"})`,
        });
      }
    }
    for (const mark of document.querySelectorAll("[data-chart]")) {
      if (!mark.getClientRects().length || getComputedStyle(mark).visibility !== "visible")
        continue;
      const { width, height } = mark.getBoundingClientRect();
      measured.add(mark);
      checked++;
      if (width <= 0 || height <= 0) {
        findings.push({
          rule: "brand-tokens",
          code: "collapsed-chart",
          severity: "error",
          selector: describe(mark),
          message: `Graf ${mark.getAttribute("data-chart")} zkolaboval na ${width}×${height}px`,
        });
      }
    }

    return {
      rule: "brand-tokens" as const,
      checked,
      elements: measured.size,
      findings,
    };
  });
}
