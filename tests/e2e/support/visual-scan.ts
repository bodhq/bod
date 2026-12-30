import { expect, type Page, test } from "@playwright/test";

import { accountPaths } from "../../../packages/core-web/src/account/navigation";
import { authPaths } from "../../../packages/core-web/src/auth/routes";
import { controlsPath, openControls } from "./controls";

export const rules = ["spacing", "field-gap", "document-width"] as const;
type Rule = (typeof rules)[number];

// Runs in the browser. Only component contracts belong here, never routes or copy.
function inspect(rule: Rule) {
  const issues: string[] = [];
  let checked = 0;
  if (rule === "document-width") {
    const root = document.documentElement;
    checked++;
    if (root.scrollWidth > root.clientWidth + 1)
      issues.push(`document ${root.scrollWidth}px > ${root.clientWidth}px`);
  }
  if (rule === "field-gap" || rule === "spacing") {
    for (const [index, label] of document.querySelectorAll(".ui-field > label").entries()) {
      if (!label.getClientRects().length || getComputedStyle(label).visibility !== "visible")
        continue;
      const body = label.parentElement?.querySelector(":scope > .ui-field-body");
      if (!body) continue;
      const control = [...body.children].find((el) => el.getBoundingClientRect().height > 0);
      if (!control) continue;
      const expected = parseFloat(getComputedStyle(label).getPropertyValue("--field-gap"));
      const actual = control.getBoundingClientRect().top - label.getBoundingClientRect().bottom;
      checked++;
      if (!(Math.abs(actual - expected) <= 0.5))
        issues.push(
          `field #${index + 1} (${control.tagName}.${control.classList[0] ?? ""}) ${actual.toFixed(2)}px expected ${expected}px`,
        );
    }
  }
  if (rule === "spacing") {
    // Resolve calc(), max(), rem and density overrides in the component's own context.
    const probe = document.createElement("span");
    probe.style.cssText =
      "position:absolute;visibility:hidden;pointer-events:none;padding:0;border:0";
    function token(el: Element, name: string) {
      const raw = getComputedStyle(el).getPropertyValue(name).trim();
      if (!raw) return Number.NaN;
      if (/^[0-9.]+px$/.test(raw)) return parseFloat(raw);
      probe.style.width = `var(${name})`;
      el.append(probe);
      const value = Number.parseFloat(getComputedStyle(probe).width);
      probe.remove();
      return value;
    }
    function check(el: Element, key: string, value: number, expected: number) {
      checked++;
      if (Math.abs(value - expected) <= 0.5) return;
      const path = [];
      for (let node: Element | null = el; node && path.length < 4; node = node.parentElement) {
        const index = node.parentElement
          ? Array.from(node.parentElement.children).indexOf(node) + 1
          : 1;
        path.unshift(
          `${node.localName}${node.classList[0] ? `.${node.classList[0]}` : ""}:nth-child(${index})`,
        );
      }
      const unit = key === "fontWeight" ? "" : "px";
      issues.push(
        `${path.join(" > ")} ${key}: ${value.toFixed(2)}${unit} expected ${expected}${unit}`,
      );
    }
    // Every visible layout participates, including module CSS and unnamed wrappers.
    const scale = new Set([0]);
    const root = getComputedStyle(document.documentElement);
    for (const key of Array.from(root)) {
      if (/^--bod-space-/.test(key)) scale.add(token(document.body, key));
    }
    for (const key of [
      "--field-gap",
      "--related-gap",
      "--group-gap",
      "--content-gap",
      "--context-inset",
      "--section-gap",
    ]) {
      if (root.getPropertyValue(key)) scale.add(token(document.body, key));
    }
    // Icon columns and field borders have their own alignment dimensions inside controls.
    const iconPadding = token(document.body, "--sidebar-icon-padding");
    if (scale.size > 1)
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
          if (edge.endsWith("px")) lengths.push(parseFloat(edge));
        }
        for (const axis of ["rowGap", "columnGap"] as const) {
          const value = style[axis];
          if (!value.endsWith("px")) continue;
          const actual = parseFloat(value);
          const nearest = lengths.reduce((a, b) =>
            Math.abs(b - actual) < Math.abs(a - actual) ? b : a,
          );
          check(el, `${axis} scale`, actual, nearest);
        }
      }

    for (const mark of document.querySelectorAll("[data-chart]")) {
      if (!mark.getClientRects().length || getComputedStyle(mark).visibility !== "visible")
        continue;
      const { width, height } = mark.getBoundingClientRect();
      checked++;
      if (width <= 0 || height <= 0)
        issues.push(`chart ${mark.getAttribute("data-chart")} collapsed to ${width} × ${height}`);
    }
    // Resolve the theme once, then inspect text nodes regardless of the owning module.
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
    function collect(list: CSSRuleList) {
      for (const rule of list) {
        if (rule instanceof CSSGroupingRule) collect(rule.cssRules);
        if (
          rule instanceof CSSStyleRule &&
          /^(clamp|min|max)\(/.test(rule.style.fontSize) &&
          rule.style.fontSize.includes("var(--")
        )
          fluid.push(rule);
      }
    }
    for (const sheet of document.styleSheets) {
      if (!sheet.href || new URL(sheet.href).origin === location.origin) collect(sheet.cssRules);
    }
    function fluidSize(el: Element, actual: number) {
      for (const rule of fluid) {
        if (!el.matches(rule.selectorText) || !el.parentElement) continue;
        probe.style.fontSize = rule.style.fontSize;
        el.parentElement.append(probe);
        const size = parseFloat(getComputedStyle(probe).fontSize);
        probe.remove();
        probe.style.removeProperty("font-size");
        if (Math.abs(actual - size) < 0.05) return true;
      }
      return false;
    }
    const weights = ["regular", "medium", "semibold", "strong", "bold"]
      .map((name) => parseFloat(root.getPropertyValue(`--bod-type-${name}`)))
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
    const visibleText = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);

    while (visibleText.nextNode()) {
      const el = visibleText.currentNode.parentElement;
      if (el && visibleText.currentNode.textContent?.trim()) textElements.add(el);
    }
    for (const el of textElements) {
      if (!el.getClientRects().length) continue;
      const style = getComputedStyle(el);
      if (style.visibility !== "visible" || el.closest("pre,code,kbd,samp")) continue;
      for (const [property, allowed] of [
        ["fontSize", sizes],
        ["fontWeight", weights],
      ] as const) {
        if (!allowed.length) continue;
        const actual = parseFloat(style[property]);
        const target = allowed.reduce((a, b) =>
          Math.abs(a - actual) < Math.abs(b - actual) ? a : b,
        );
        if (property === "fontSize" && Math.abs(actual - target) > 0.5 && fluidSize(el, actual)) {
          checked++;
          continue;
        }
        check(el, property, actual, target);
      }
      if (sizes.length) {
        checked++;
        if (style.fontFamily !== family)
          issues.push(`${el.localName}.${el.classList[0]} font-family ${style.fontFamily}`);
      }
      if (palette.size) {
        checked++;
        if (!palette.has(style.color))
          issues.push(`${el.localName}.${el.classList[0]} text color ${style.color}`);
      }
    }
    for (const card of document.querySelectorAll(
      ".ui-panel[data-surface=card][data-padded=true]",
    )) {
      const box = card.getBoundingClientRect();
      if (!box.height) continue;
      const style = getComputedStyle(card);
      const padding = token(card, "--panel-padding");
      const edge = padding + parseFloat(style.borderLeftWidth);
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
          const expected = padding + parseFloat(style.getPropertyValue(`border-${side}-width`));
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
          check(card, `card ${side}`, distance, expected);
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
          "card content inset",
          rect.left - box.left + parseFloat(getComputedStyle(item).paddingLeft),
          edge,
        );
      }
    }
    // Flatten layout wrappers so the last filter and first result are neighbours.
    const rails =
      ".ui-pane-scroll, .ui-pane-filters, .ui-selection-list, .ui-choice-group[data-layout=list], [role=listbox], [role=menu], nav, [role=navigation]";
    for (const rail of document.querySelectorAll(rails)) {
      if (!rail.getBoundingClientRect().height) continue;
      const rows: Element[] = [];
      function visit(parent: Element) {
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
      }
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
        check(row, "row distance", b.top - a.bottom, gap);
      }
    }
    const navigation =
      ".responsive-navigation-links:has(> .ui-sub-navigation), .module-topbar .responsive-navigation-links:has(> .nav-list[data-orientation=horizontal])";
    const filters =
      ".ui-pane-filters, .ui-filter-surface, .ui-form-grid[data-layout=filters], .ui-panel-toolbar:has(> .ui-field .ui-select-control, > .ui-field input[type=search], > .checkbox-field, > .ui-choice-strip, > .ui-choice-group[data-segmented])";
    // Measure both sides of the actual track, including nested wrappers and margins.
    for (const el of document.querySelectorAll(navigation)) {
      const outer = el.getBoundingClientRect();
      const inner = el
        .querySelector(":scope > :is(.nav-list,.ui-sub-navigation)")
        ?.getBoundingClientRect();
      if (!outer.height || !inner?.height) continue;
      const inset = token(el, "--track-inset");
      check(el, "track top", inner.top - outer.top, inset);
      check(el, "track bottom", outer.bottom - inner.bottom, inset);
      check(el, "track left", inner.left - outer.left, inset);
      check(el, "track right", outer.right - inner.right, inset);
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
          `segment ${side}`,
          parseFloat(style[`padding${side}`]) + parseFloat(style[`border${side}Width`]),
          inset,
        );
    }
    for (const el of document.querySelectorAll(
      ".ui-select-popup, .ui-select-popup .ui-selection-list",
    )) {
      if (!el.getClientRects().length) continue;
      check(el, "menu gap", parseFloat(getComputedStyle(el).rowGap), token(el, "--menu-inset"));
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
          check(el, side, parseFloat(style[side]), expected);
      }
    }
    for (const el of document.querySelectorAll(
      ".app-shell > .app-sidebar, .nav-list, .ui-settings-navigation .ui-choice-group[data-layout=list]",
    )) {
      if (!el.getClientRects().length) continue;
      const style = getComputedStyle(el);
      check(el, "navigation gap", parseFloat(style.rowGap), token(el, "--nav-gap"));
      if (el.matches(".app-sidebar")) {
        const inset = token(el, "--sidebar-inset");
        check(el, "paddingLeft", parseFloat(style.paddingLeft), inset);
        check(el, "paddingRight", parseFloat(style.paddingRight), inset);
      }
    }
    // Measure rendered rows, including buttons supplied through fragments or permission checks.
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
      )
        issues.push("options before create");
      // Inline field controls can flank a value (e.g. previous / next period).
      if (!bar.matches(".ui-panel-toolbar, .ui-filter-surface")) continue;
      const actions = items.filter((el) =>
        el.matches(".ui-button, .ui-navigation-button, .ui-field-actions"),
      );
      const firstField = fields[0];
      const lastField = fields.at(-1);
      const firstAction = actions[0];
      if (!firstField || !lastField || !firstAction) continue;
      checked++;
      if (items.indexOf(lastField) > items.indexOf(firstAction))
        issues.push("toolbar action before filters");
      if (style.display !== "flex" || items.length !== fields.length + actions.length) continue;
      const gap = parseFloat(style.columnGap) || 0;
      const available =
        bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const needed =
        fields.length * 14 * parseFloat(getComputedStyle(document.documentElement).fontSize) +
        actions.reduce((sum, el) => sum + el.getBoundingClientRect().width, 0) +
        gap * (items.length - 1);
      if (available + 1 < needed) continue;
      const bottom = firstField.getBoundingClientRect().bottom;
      for (const el of items.slice(1)) {
        const rect = el.getBoundingClientRect();
        if (rect.top >= bottom) issues.push("toolbar wrapped despite available space");
      }
    }
    for (const action of document.querySelectorAll(
      '[data-create], .panel-header > .page-actions > .ui-button[data-variant="primary"], .ui-panel-toolbar > .ui-button[data-variant="primary"]',
    )) {
      if (!action.getClientRects().length) continue;
      checked++;
      if (action.closest(".panel-header")) issues.push("primary action in heading");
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
        const inset = parseFloat(style[`padding${side}`]);
        if (space < inset - 1) check(action, `toolbar action ${side}`, space, inset);
      }
    }
    for (const content of document.querySelectorAll(
      '.module-layout:not([data-layout=workspace]) > .module-topbar:empty + .module-layout-content:has(.panel-header[data-variant="page"])',
    )) {
      if (!content.getClientRects().length) continue;
      check(
        content,
        "heading top inset",
        parseFloat(getComputedStyle(content).paddingTop),
        token(content, "--layout-gap"),
      );
    }
    for (const header of document.querySelectorAll<HTMLElement>(
      ".module-layout-content .panel-header[data-variant=page] > .panel-header-copy",
    )) {
      if (!header.checkVisibility({ checkVisibilityCSS: true })) continue;
      const title = header.querySelector(":scope > :is(h1,h2,h3,h4,h5,h6)")?.textContent?.trim();
      const description = header.querySelector<HTMLElement>(":scope > .panel-description");
      if (!title || description?.querySelector(".ui-skeleton")) continue;
      checked++;
      if (
        !description?.checkVisibility({ checkVisibilityCSS: true }) ||
        !description.innerText.trim() ||
        description.innerText.trim() === title
      )
        issues.push(`missing page description: ${title}`);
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
      check(header, "extra heading inset", parseFloat(getComputedStyle(header).paddingTop), 0);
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
      check(el, "row-gap", parseFloat(style.rowGap), expected);
      if (style.display === "grid") check(el, "column-gap", parseFloat(style.columnGap), expected);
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
          "vertical distance",
          child.getBoundingClientRect().top - previous.getBoundingClientRect().bottom,
          expected,
        );
      }
    }
    for (const body of document.querySelectorAll(".ui-detail-bar + .ui-detail-body")) {
      const title = body.previousElementSibling?.querySelector("h3");
      if (!title?.getClientRects().length) continue;
      for (const item of body.querySelectorAll(".ui-eyebrow > time, .inbox-target")) {
        const start = item.matches("time")
          ? item
          : [...item.children].find((child) => child.getClientRects().length);
        if (start)
          check(
            item,
            "title axis",
            start.getBoundingClientRect().left - title.getBoundingClientRect().left,
            0,
          );
      }
    }
  }
  return { checked, issues };
}

export function inspectSpacing(page: Page) {
  return page.evaluate(inspect, "spacing" as const);
}

export async function settle(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

export async function scan(page: Page, rule: Rule, authenticated: boolean) {
  const specimen = controlsPath;
  const routes = new Set<string>(
    authenticated
      ? [authPaths.home, authPaths.security, accountPaths.notifications]
      : [authPaths.login, authPaths.activate, authPaths.reset, specimen],
  );
  let checked = 0;
  let matched = 0;
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of routes) {
    if (routes.size > 200) throw new Error("Unbounded navigation, inspect generated URLs");
    const route = new URL(path, "http://localhost");
    const id = [route.pathname, ...route.searchParams.keys()].join(" ");
    await test.step(id, async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const response = path.startsWith(specimen)
        ? await openControls(page, path.slice(specimen.length))
        : await page.goto(path);
      expect(response?.ok(), id).toBe(true);
      const main = page
        .locator(
          authenticated
            ? "main.app-main"
            : path.startsWith(specimen)
              ? ".specimen-content"
              : ".login-main form",
        )
        .first();
      await main.waitFor({ timeout: 15000 });
      await expect(main).not.toHaveText("");
      await expect(
        main.locator(".ui-skeleton:visible:not(.grading-average-cell *)"),
        id,
      ).toHaveCount(0, { timeout: 15000 });
      expect(new URL(page.url()).pathname).toBe(path.split("?")[0]);
      const links = await page.evaluate(
        (prefix) => {
          return [
            ...document.querySelectorAll<HTMLAnchorElement>(
              "nav a[href], [role=navigation] a[href]",
            ),
          ].flatMap((a) => {
            const url = new URL(a.href);
            if (url.origin !== location.origin || url.hash || !url.pathname.startsWith(prefix))
              return [];
            url.searchParams.sort();
            return [url.pathname + url.search];
          });
        },
        authenticated ? "/app/" : specimen,
      );
      for (const link of links)
        if (authenticated || link.startsWith(`${specimen}/`)) routes.add(link);
      let hits = 0;
      for (const width of [1440, 390]) {
        await settle(page, width);
        const result = await page.evaluate(inspect, rule);
        if (authenticated && path === authPaths.home && rule === "spacing") {
          await page.locator("button:has(.inbox-bell):visible").first().click({ timeout: 5000 });
          await page.locator(".ui-popover .ui-detail-body").waitFor({ timeout: 5000 });
          await expect(page.locator(".ui-popover .ui-skeleton:visible")).toHaveCount(0);
          const overlay = await page.evaluate(inspect, rule);
          expect.soft(overlay.issues, `popover @ ${width}`).toEqual([]);
          await page.keyboard.press("Escape");
        }
        if (result.issues.length) console.warn(id, width, result.issues.slice(0, 3));
        hits += result.checked;
        expect.soft(result.issues, `${rule} ${id} @ ${width}`).toEqual([]);
      }
      checked += hits;
      if (hits) matched++;
    });
  }
  if (authenticated) expect(routes.size, "Missing application navigation").toBeGreaterThan(3);
  else expect(routes.size, "Missing specimen navigation").toBeGreaterThan(4);
  console.log(`${rule}: ${routes.size} routes, ${matched} applicable, ${checked} checks`);
  expect(checked, rule).toBeGreaterThan(0);
}
