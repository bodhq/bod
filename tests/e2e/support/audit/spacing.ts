import type { Page } from "@playwright/test";
import type { AuditFinding, RuleAuditResult } from "./types";

/**
 * Pravidlo 1: Rozestupy a rytmus (brand/docs/interface/foundations.md, controls.md, layout.md).
 * Ověřuje field-gap, tokenovou škálu gapů, symetrický padding karet a povrchů,
 * rytmus v seznamech/navigaci, pořadí prvků v toolbarech a reálnou vzdálenost potomků ve stacích.
 */
export async function auditSpacing(page: Page): Promise<RuleAuditResult> {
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

    const check = (
      el: Element,
      code: string,
      actual: number,
      expected: number,
      tolerance = 0.5,
    ) => {
      if (!Number.isFinite(actual) || !Number.isFinite(expected)) return;
      measured.add(el);
      checked++;
      if (Math.abs(actual - expected) <= tolerance) return;
      findings.push({
        rule: "spacing",
        code,
        severity: "error",
        selector: describe(el),
        message: `${code}: ${actual.toFixed(2)}px, očekáváno ${expected.toFixed(2)}px`,
        measured: `${actual.toFixed(2)}px`,
        expected: `${expected.toFixed(2)}px`,
      });
    };

    // 1. --field-gap mezi popiskem a ovladačem
    for (const label of document.querySelectorAll(".ui-field > label")) {
      if (!label.getClientRects().length || getComputedStyle(label).visibility !== "visible")
        continue;
      const body = label.parentElement?.querySelector(":scope > .ui-field-body");
      if (!body) continue;
      const control = [...body.children].find((el) => {
        const style = getComputedStyle(el);
        return (
          style.position !== "absolute" &&
          style.position !== "fixed" &&
          style.visibility !== "hidden" &&
          el.getBoundingClientRect().height > 0
        );
      });
      if (!control) continue;
      const expected = Number.parseFloat(getComputedStyle(label).getPropertyValue("--field-gap"));
      const actual = control.getBoundingClientRect().top - label.getBoundingClientRect().bottom;
      measured.add(label);
      check(control, "field-gap", actual, expected);
    }

    // 2. Všechny flex/grid rowGap a columnGap patří do tokenové škály
    const scale = new Set<number>([0]);
    const root = getComputedStyle(document.documentElement);
    for (const key of Array.from(root)) {
      if (/^--bod-space-/.test(key)) {
        const value = token(document.body, key);
        if (Number.isFinite(value)) scale.add(value);
      }
    }
    for (const key of [
      "--field-gap",
      "--related-gap",
      "--group-gap",
      "--content-gap",
      "--context-inset",
      "--section-gap",
    ]) {
      if (root.getPropertyValue(key)) {
        const value = token(document.body, key);
        if (Number.isFinite(value)) scale.add(value);
      }
    }
    const iconPadding = token(document.body, "--sidebar-icon-padding");
    if (scale.size > 1) {
      for (const el of document.querySelectorAll("body *")) {
        if (el.childElementCount < 2) continue;
        const style = getComputedStyle(el);
        if (
          !/(grid|flex)$/.test(style.display) ||
          !el.getClientRects().length ||
          style.visibility !== "visible"
        )
          continue;
        const lengths = [...scale];
        if (el.closest("button,a,label,[role=button]") && el.querySelector("svg")) {
          if (Number.isFinite(iconPadding)) lengths.push(iconPadding);
          const edge = style.getPropertyValue("--field-edge").trim();
          if (edge.endsWith("px")) lengths.push(Number.parseFloat(edge));
        }
        for (const axis of ["rowGap", "columnGap"] as const) {
          const value = style[axis];
          if (!value.endsWith("px")) continue;
          const actual = Number.parseFloat(value);
          const nearest = lengths.reduce((a, b) =>
            Math.abs(b - actual) < Math.abs(a - actual) ? b : a,
          );
          check(el, `${axis}-scale`, actual, nearest);
        }
      }
    }

    // 3. Symetrický padding karet a zarovnání vnitřního obsahu
    for (const card of document.querySelectorAll(
      ".ui-panel[data-surface=card][data-padded=true]",
    )) {
      const box = card.getBoundingClientRect();
      if (!box.height) continue;
      const style = getComputedStyle(card);
      const padding = token(card, "--panel-padding");
      const edge = padding + Number.parseFloat(style.borderLeftWidth);
      const children = [...card.children]
        .filter((child) => !["fixed", "absolute"].includes(getComputedStyle(child).position))
        .map((child) => child.getBoundingClientRect())
        .filter((rect) => rect.width && rect.height);
      if (children.length && Number.isFinite(edge)) {
        for (const [side, distance] of [
          ["top", Math.min(...children.map((r) => r.top)) - box.top],
          ["bottom", box.bottom - Math.max(...children.map((r) => r.bottom))],
          ["left", Math.min(...children.map((r) => r.left)) - box.left],
          ["right", box.right - Math.max(...children.map((r) => r.right))],
        ] as const) {
          const expected =
            padding + Number.parseFloat(style.getPropertyValue(`border-${side}-width`));
          if (
            side === "bottom" &&
            distance > expected &&
            card.parentElement &&
            /grid|flex/.test(getComputedStyle(card.parentElement).display) &&
            [...card.parentElement.children].some(
              (el) => el !== card && Math.abs(el.getBoundingClientRect().bottom - box.bottom) < 0.5,
            )
          )
            continue;
          check(card, `card-${side}`, distance, expected);
        }
      }
      for (const item of card.querySelectorAll(
        ".panel-header, .ui-flat-list > .ui-record-row .ui-record-target, .ui-flat-list > li > a > span:first-child, .ui-detail-section > .ui-section-link, .overview-widget-line > a.nav-link",
      )) {
        if (
          !item.getClientRects().length ||
          item.closest(".ui-panel[data-surface=card]") !== card ||
          item.closest(".page-actions")
        )
          continue;
        const rect = item.getBoundingClientRect();
        check(
          item,
          "card-content-inset",
          rect.left - box.left + Number.parseFloat(getComputedStyle(item).paddingLeft),
          edge,
        );
      }
    }

    // 4. Rytmus řádků v navigaci, výběrech a nabídkách
    const rails =
      ".ui-pane-scroll, .ui-pane-filters, .ui-selection-list, .ui-choice-group[data-layout=list], [role=listbox], [role=menu], nav, [role=navigation]";
    for (const rail of document.querySelectorAll(rails)) {
      if (!rail.getBoundingClientRect().height) continue;
      const rows: Element[] = [];
      const visit = (parent: Element) => {
        for (const child of parent.children) {
          const style = getComputedStyle(child);
          if (style.display === "contents") {
            visit(child);
            continue;
          }
          if (style.visibility !== "visible" || ["absolute", "fixed"].includes(style.position))
            continue;
          const box = child.getBoundingClientRect();
          if (!box.width || !box.height) continue;
          if (
            child.matches(
              ".ui-pane-filters,.ui-selection-list,.ui-choice-group[data-layout=list],:is(div,ul,ol):has(> :is(button,a,[role=option],[role=menuitem]):first-child)",
            ) ||
            child.querySelector(
              ".ui-pane-filters,.ui-selection-list,.ui-choice-group[data-layout=list]",
            )
          )
            visit(child);
          else rows.push(child);
        }
      };
      visit(rail);
      if (rows.length < 2) continue;
      const gap = token(
        rail,
        rail.closest(".ui-select-popup, .ui-command-results") ? "--menu-inset" : "--nav-gap",
      );
      for (const [i, row] of rows.entries()) {
        const previous = rows[i - 1];
        if (!previous) continue;
        const a = previous.getBoundingClientRect();
        const b = row.getBoundingClientRect();
        if (
          Math.min(a.right, b.right) - Math.max(a.left, b.left) <
          Math.max(a.width, b.width) * 0.9
        )
          continue;
        check(row, "row-distance", b.top - a.bottom, gap);
      }
    }

    // 5. Odsazení navigačních lišt, segmentů, nabídek a povrchů
    const navigation =
      ".responsive-navigation-links:has(> .ui-sub-navigation), .module-topbar .responsive-navigation-links:has(> .nav-list[data-orientation=horizontal])";
    const filters =
      ".ui-pane-filters, .ui-filter-surface, .ui-form-grid[data-layout=filters], .ui-panel-toolbar:has(> .ui-field .ui-select-control, > .ui-field input[type=search], > .checkbox-field, > .ui-choice-strip, > .ui-choice-group[data-segmented])";
    for (const el of document.querySelectorAll(navigation)) {
      const outer = el.getBoundingClientRect();
      const inner = el
        .querySelector(":scope > :is(.nav-list,.ui-sub-navigation)")
        ?.getBoundingClientRect();
      if (!outer.height || !inner?.height) continue;
      const inset = token(el, "--track-inset");
      check(el, "track-top", inner.top - outer.top, inset);
      check(el, "track-bottom", outer.bottom - inner.bottom, inset);
      check(el, "track-left", inner.left - outer.left, inset);
      check(el, "track-right", outer.right - inner.right, inset);
    }
    for (const el of document.querySelectorAll(".ui-choice-group[data-segmented]")) {
      if (!el.getClientRects().length) continue;
      const style = getComputedStyle(el);
      const embedded =
        el.closest(`${filters}, .ui-select-popup[data-categories]`) ||
        el.matches("[data-layout=icons]");
      const inset = embedded ? 0 : token(el, "--track-inset");
      for (const side of ["Left", "Right", "Top", "Bottom"] as const)
        check(
          el,
          `segment-${side.toLowerCase()}`,
          Number.parseFloat(style[`padding${side}`]) +
            Number.parseFloat(style[`border${side}Width`]),
          inset,
        );
    }
    for (const el of document.querySelectorAll(
      ".ui-select-popup, .ui-select-popup .ui-selection-list",
    )) {
      if (!el.getClientRects().length) continue;
      check(
        el,
        "menu-gap",
        Number.parseFloat(getComputedStyle(el).rowGap),
        token(el, "--menu-inset"),
      );
    }
    const surfaces = [
      [".ui-panel[data-padded=true]", "--panel-padding"],
      [".ui-control-surface, .ui-select-popup", "--menu-inset"],
      [filters, "--track-inset"],
      [".ui-detail-body", "--context-inset"],
      [".ui-settings-navigation > .ui-pane-scroll", "--sidebar-inset"],
    ] as const;
    for (const [selector, name] of surfaces) {
      for (const el of document.querySelectorAll(selector)) {
        if (!el.getClientRects().length) continue;
        const expected = el.matches(".ui-context-pane .ui-pane-filters") ? 0 : token(el, name);
        const style = getComputedStyle(el);
        for (const side of ["paddingLeft", "paddingRight", "paddingTop", "paddingBottom"] as const)
          check(el, side, Number.parseFloat(style[side]), expected);
      }
    }
    for (const el of document.querySelectorAll(
      ".app-shell > .app-sidebar, .nav-list, .ui-settings-navigation .ui-choice-group[data-layout=list]",
    )) {
      if (!el.getClientRects().length) continue;
      const style = getComputedStyle(el);
      check(el, "navigation-gap", Number.parseFloat(style.rowGap), token(el, "--nav-gap"));
      if (el.matches(".app-sidebar")) {
        const inset = token(el, "--sidebar-inset");
        check(el, "sidebar-padding-left", Number.parseFloat(style.paddingLeft), inset);
        check(el, "sidebar-padding-right", Number.parseFloat(style.paddingRight), inset);
      }
    }

    // 6. Pořadí filtrů a akcí v toolbaru + zákaz primární akce v záhlaví stránky
    for (const bar of document.querySelectorAll(
      ".ui-panel-toolbar, .ui-filter-surface, .ui-field-actions",
    )) {
      const style = getComputedStyle(bar);
      if (!bar.getClientRects().length) continue;
      const items = Array.from(bar.children).filter((el) => el.getBoundingClientRect().width > 0);
      const fields = items.filter((el) => el.matches(".ui-field"));
      const options = items.find((el) => el.matches('[aria-haspopup="menu"]'));
      if (
        options &&
        items.some(
          (el) => el.matches("[data-create]") && items.indexOf(el) > items.indexOf(options),
        )
      ) {
        findings.push({
          rule: "spacing",
          code: "toolbar-options-before-create",
          severity: "error",
          selector: describe(bar),
          message: "Nabídka možností leží před hlavní akcí vytvoření",
        });
      }
      if (!bar.matches(".ui-panel-toolbar, .ui-filter-surface")) continue;
      const actions = items.filter((el) =>
        el.matches(".ui-button, .ui-navigation-button, .ui-field-actions"),
      );
      const firstField = fields[0];
      const lastField = fields.at(-1);
      const firstAction = actions[0];
      if (!firstField || !lastField || !firstAction) continue;
      measured.add(bar);
      checked++;
      if (items.indexOf(lastField) > items.indexOf(firstAction)) {
        findings.push({
          rule: "spacing",
          code: "toolbar-action-before-filters",
          severity: "error",
          selector: describe(bar),
          message: "Akce v toolbaru je před filtry",
        });
      }
      if (style.display !== "flex" || items.length !== fields.length + actions.length) continue;
      const gap = Number.parseFloat(style.columnGap) || 0;
      const available =
        bar.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight);
      const needed =
        fields.length *
          14 *
          Number.parseFloat(getComputedStyle(document.documentElement).fontSize) +
        actions.reduce((sum, el) => sum + el.getBoundingClientRect().width, 0) +
        gap * (items.length - 1);
      if (available + 1 < needed) continue;
      const bottom = firstField.getBoundingClientRect().bottom;
      for (const el of items.slice(1)) {
        if (el.getBoundingClientRect().top >= bottom) {
          findings.push({
            rule: "spacing",
            code: "toolbar-premature-wrap",
            severity: "error",
            selector: describe(bar),
            message: "Toolbar se zalomil i přes dostatek vodorovného místa",
          });
          break;
        }
      }
    }

    for (const action of document.querySelectorAll(
      '[data-create], .panel-header > .page-actions > .ui-button[data-variant="primary"], .ui-panel-toolbar > .ui-button[data-variant="primary"]',
    )) {
      if (!action.getClientRects().length) continue;
      measured.add(action);
      checked++;
      if (action.closest(".panel-header")) {
        findings.push({
          rule: "spacing",
          code: "primary-action-in-heading",
          severity: "error",
          selector: describe(action),
          message: "Primární akce je umístěná v .panel-header místo v liště úlohy",
        });
      }
      const bar = action.closest(".ui-panel-toolbar, .ui-filter-surface");
      if (!bar) continue;
      const bounds = bar.getBoundingClientRect();
      const rect = action.getBoundingClientRect();
      const style = getComputedStyle(bar);
      for (const [side, space] of [
        ["Left", rect.left - bounds.left],
        ["Right", bounds.right - rect.right],
        ["Top", rect.top - bounds.top],
        ["Bottom", bounds.bottom - rect.bottom],
      ] as const) {
        const inset = Number.parseFloat(style[`padding${side}`]);
        if (space < inset - 1) check(action, `toolbar-action-${side.toLowerCase()}`, space, inset);
      }
    }

    // 7. Vzdálenosti ve stacích a odsazení záhlaví stránky
    for (const content of document.querySelectorAll(
      '.module-layout:not([data-layout=workspace]) > .module-topbar:empty + .module-layout-content:has(.panel-header[data-variant="page"])',
    )) {
      if (!content.getClientRects().length) continue;
      check(
        content,
        "heading-top-inset",
        Number.parseFloat(getComputedStyle(content).paddingTop),
        token(content, "--layout-gap"),
      );
    }
    const pageStack =
      ".module-layout-content .ui-stack:has(> .panel-header[data-variant=page], > .ui-panel > .responsive-navigation .ui-sub-navigation)";
    for (const header of document.querySelectorAll(
      ".module-layout-content .panel-header[data-variant=page]",
    )) {
      if (
        !header.getClientRects().length ||
        header.closest(
          ".ui-panel[data-padded=true], .ui-popover, .dialog-content, .ui-brand-header",
        )
      )
        continue;
      check(
        header,
        "extra-heading-inset",
        Number.parseFloat(getComputedStyle(header).paddingTop),
        0,
      );
    }
    const gaps = [
      [".overview-primary, .overview-secondary", "--layout-gap"],
      [pageStack, "--layout-gap"],
      [".ui-form-grid[data-layout=filters], .ui-pane-filters", "--track-inset"],
      [".ui-form-grid, .ui-detail-body, .ui-profile-card", "--content-gap"],
      ["[data-compact=true]", "--group-gap"],
      ["[data-spacing=label]", "--field-gap"],
      ["[data-spacing=related]", "--related-gap"],
    ] as const;
    for (const el of document.querySelectorAll(
      `${pageStack}, .ui-stack:not(.ui-panel), .ui-form-grid, .ui-detail-body, .ui-pane-filters`,
    )) {
      if (!el.getClientRects().length) continue;
      const name = gaps.find(([selector]) => el.matches(selector))?.[1] ?? "--section-gap";
      const expected = token(el, name);
      const style = getComputedStyle(el);
      check(el, "stack-row-gap", Number.parseFloat(style.rowGap), expected);
      if (style.display === "grid")
        check(el, "stack-column-gap", Number.parseFloat(style.columnGap), expected);
      if (style.display !== "flex" || style.flexDirection !== "column") continue;
      const children = [...el.children].filter(
        (child) =>
          child.getBoundingClientRect().height > 0 &&
          !["absolute", "fixed"].includes(getComputedStyle(child).position),
      );
      for (const [i, child] of children.entries()) {
        const previous = children[i - 1];
        if (!previous) continue;
        check(
          child,
          "stack-vertical-distance",
          child.getBoundingClientRect().top - previous.getBoundingClientRect().bottom,
          expected,
        );
      }
    }

    // 8. Zarovnání obsahu detailu na osu nadpisu
    for (const body of document.querySelectorAll(".ui-detail-bar + .ui-detail-body")) {
      const title = body.previousElementSibling?.querySelector("h3");
      if (!title?.getClientRects().length) continue;
      for (const item of body.querySelectorAll(".ui-eyebrow > time, .inbox-target")) {
        const start = item.matches("time")
          ? item
          : [...item.children].find((child) => child.getClientRects().length);
        if (start) {
          check(
            item,
            "detail-title-axis",
            start.getBoundingClientRect().left - title.getBoundingClientRect().left,
            0,
          );
        }
      }
    }

    // 9. Sousední viditelná tlačítka ve stejném řádku se nesmí dotýkat (např. DialogActions bez FormActions)
    for (const parent of document.querySelectorAll("body *")) {
      if (parent.childElementCount < 2) continue;
      if (
        parent.matches(
          ".ui-choice-group, .visual-calendar-row, .visual-calendar, .rdp-week, [role=radiogroup]",
        )
      )
        continue;
      const buttons = [...parent.children].filter(
        (el) =>
          el.matches(".ui-button, .ui-navigation-button") &&
          el.getBoundingClientRect().width > 0 &&
          el.getBoundingClientRect().height > 0 &&
          getComputedStyle(el).visibility === "visible",
      );
      if (buttons.length < 2) continue;
      for (let i = 1; i < buttons.length; i++) {
        const prev = buttons[i - 1]?.getBoundingClientRect();
        const curr = buttons[i]?.getBoundingClientRect();
        if (!prev || !curr) continue;
        const verticalOverlap = Math.min(prev.bottom, curr.bottom) - Math.max(prev.top, curr.top);
        if (verticalOverlap < Math.min(prev.height, curr.height) * 0.5) continue;
        const gap = curr.left - prev.right;
        measured.add(parent);
        checked++;
        if (gap < 3.5) {
          findings.push({
            rule: "spacing",
            code: "adjacent-buttons-touching",
            severity: "error",
            selector: describe(parent),
            message: `Sousední tlačítka mají nedostatečný rozestup ${gap.toFixed(1)}px (očekáváno >= 4px)`,
            measured: `${gap.toFixed(1)}px`,
            expected: ">= 4px",
          });
        }
      }
    }

    // 10. Paticka dialogu musi mit akce v .form-actions nebo flex/grid rozvrzeni s mezerou
    for (const footer of document.querySelectorAll(".dialog-footer")) {
      if (!footer.getClientRects().length || !footer.childElementCount) continue;
      const directButtons = [...footer.children].filter((el) =>
        el.matches(".ui-button, .ui-navigation-button"),
      );
      if (directButtons.length >= 2) {
        const style = getComputedStyle(footer);
        const gap = Number.parseFloat(style.columnGap) || 0;
        measured.add(footer);
        checked++;
        if (!/(flex|grid)$/.test(style.display) || gap < 4) {
          findings.push({
            rule: "spacing",
            code: "dialog-footer-missing-form-actions",
            severity: "error",
            selector: describe(footer),
            message:
              "Tlačítka v .dialog-footer nejsou zabalená ve FormActions a nemají definovanou mezeru",
            measured: `${style.display} / ${gap.toFixed(1)}px`,
            expected: "FormActions (flex gap >= 4px)",
          });
        }
      }
    }

    // 11. Sousední řádky seznamu s odznaky (.ui-badge) nesmí mít 0px svislou mezeru
    for (const list of document.querySelectorAll("ul, ol")) {
      if (!list.getClientRects().length || list.childElementCount < 2) continue;
      const badgeRects = [...list.children]
        .filter((li) => li.getBoundingClientRect().height > 0)
        .map((li) => li.querySelector(":scope > .ui-badge")?.getBoundingClientRect() ?? null);
      for (let i = 1; i < badgeRects.length; i++) {
        const prev = badgeRects[i - 1];
        const curr = badgeRects[i];
        if (!prev || !curr) continue;
        const horizontalOverlap = Math.min(prev.right, curr.right) - Math.max(prev.left, curr.left);
        if (horizontalOverlap <= 0) continue;
        const vGap = curr.top - prev.bottom;
        measured.add(list);
        checked++;
        if (vGap < 2) {
          findings.push({
            rule: "spacing",
            code: "adjacent-list-badges-touching",
            severity: "error",
            selector: describe(list),
            message: `Odznaky v sousedních řádcích seznamu se dotýkají (${vGap.toFixed(1)}px, očekáváno >= 2px)`,
            measured: `${vGap.toFixed(1)}px`,
            expected: ">= 2px",
          });
        }
      }
    }

    return {
      rule: "spacing" as const,
      checked,
      elements: measured.size,
      findings,
    };
  });
}
