import { expect, type Locator, test } from "@playwright/test";

import { contrast } from "./contrast";

async function measure(control: Locator) {
  const style = await control.evaluate((element) => {
    const css = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return {
      height: rect.height,
      inset: css.paddingInlineEnd,
      radius: css.borderTopLeftRadius,
      font: css.fontSize,
      ink: css.color,
      background: css.backgroundColor,
      edge: css.borderTopColor,
      surface: [css.backgroundColor, css.borderTopColor, css.boxShadow],
    };
  });
  const rgb = (value: string) => value.match(/\d+/g)?.map(Number) ?? [];
  const background = rgb(style.background);
  return {
    ...style,
    textContrast: contrast(rgb(style.ink), background),
    edgeContrast: contrast(rgb(style.edge), background),
  };
}

for (const theme of ["light", "dark"] as const) {
  test(`fields share geometry and active surface in ${theme} mode`, async ({ page }) => {
    test.setTimeout(90000);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/app/dev/ui");
    const fields = page.locator(".ui-form-grid");
    const controls = [
      fields.locator('input.ui-control:not([type="search"])').first(),
      fields.locator('input[type="search"]').first(),
      fields.locator("button.ui-control:not(.ui-date-range-control)").first(),
      fields.locator(".ui-date-range-control").nth(0),
      fields.locator(".ui-date-range-control").nth(1),
    ] as const;
    await controls[0].waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, density, corners] of [
      [320, "compact", "round"],
      [400, "standard", "soft"],
      [1280, "relaxed", "subtle"],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(
        (settings) => {
          Object.assign(document.documentElement.dataset, settings);
          document.documentElement.classList.toggle("dark", settings.theme === "dark");
        },
        { theme, density, corners },
      );
      const base = await measure(controls[0]);
      expect(base.height).toBeGreaterThanOrEqual(44);
      let active: string[] | undefined;
      for (const control of controls) {
        const idle = await measure(control);
        expect(idle.height).toBe(base.height);
        expect(idle.inset).toBe(base.inset);
        expect(idle.radius).toBe(base.radius);
        expect(idle.font).toBe(base.font);
        expect(idle.textContrast).toBeGreaterThanOrEqual(4.5);
        expect(idle.edgeContrast).toBeGreaterThanOrEqual(3);
        await control.click();
        if (await control.evaluate((el) => el.tagName === "BUTTON")) {
          await expect(control).toHaveAttribute("aria-expanded", "true");
        }
        const current = await measure(control);
        expect(current.height).toBe(idle.height);
        expect(current.surface[2]).not.toBe("none");
        active ??= current.surface;
        expect(current.surface).toEqual(active);
        await page.keyboard.press("Escape");
        await page.mouse.move(0, 0);
      }
      await expect(fields.locator('input[type="range"]').first()).toHaveCSS(
        "min-height",
        `${base.height}px`,
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }

    await page.setViewportSize({ width: 320, height: 900 });
    await page.evaluate(() => {
      const root = document.documentElement;
      root.style.fontSize = "200%";
      Object.assign(root.dataset, { density: "standard", corners: "soft" });
    });
    await fields
      .locator("label")
      .first()
      .evaluate((label) => {
        const text = Array.from(label.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
        if (!text) throw new Error("Missing field label");
        text.textContent = "Přihlašovací jméno vyučujícího s dlouhým příjmením";
      });
    const slider = fields.locator('input[type="range"]').first();
    await slider.focus();
    await page.keyboard.press("End");
    await expect(slider).toHaveValue((await slider.getAttribute("max")) ?? "");
    const track = await slider.boundingBox();
    const scale = await fields.locator(".ui-slider-scale").first().boundingBox();
    expect(scale?.x).toBe(track?.x);
    expect(scale?.width).toBe(track?.width);
    await controls[0].focus();
    await page.keyboard.press("Tab");
    await expect(controls[1]).toBeFocused();
    expect(await controls[1].evaluate((el) => el.matches(":focus-visible"))).toBe(true);
    expect((await measure(controls[1])).height).toBeGreaterThanOrEqual(88);
    await page.keyboard.press("Shift+Tab");
    await expect(controls[0]).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });
}

test("field icons share the text edge and password actions keep their target", async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const route of ["/app/dev/ui", "/login"]) {
    await page.goto(route);
    const login = route === "/login";
    const area = page.locator(login ? ".ui-password-control" : "body").first();
    await (login ? area : area.locator(".ui-form-grid .ui-date-range-control").first()).waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 400, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const failures = await area.evaluate((area, login) => {
        const root = document.documentElement;
        const errors: string[] = [];
        const samples = login
          ? [area]
          : [
              ".ui-form-grid .ui-search-control",
              ".ui-form-grid button.ui-select-control",
              ".ui-form-grid .ui-date-range-control",
            ].map((selector) => area.querySelector(selector));
        for (const [density, corners, fontSize, inset] of [
          ["standard", "soft", "100%", 13],
          ["compact", "round", "100%", 17.5],
          ["relaxed", "round", "100%", 19],
          ["standard", "subtle", "200%", 13],
        ] as const) {
          Object.assign(root.dataset, { density, corners });
          root.style.fontSize = fontSize;
          for (const sample of samples) {
            const icon = sample?.querySelector("svg:last-of-type");
            if (!sample || !icon) throw new Error("Missing field icon");
            const box = sample.getBoundingClientRect();
            const glyph = icon.getBoundingClientRect();
            const search = sample.matches(".ui-search-control");
            const edge = search ? glyph.left - box.left : box.right - glyph.right;
            const key = [density, corners, fontSize, sample.className].join(" ");
            if (Math.abs(edge - inset) > 0.5) errors.push(`${key} inset ${edge}`);
            if (Math.abs(glyph.top + glyph.height / 2 - box.top - box.height / 2) > 0.5)
              errors.push(`${key} center`);
            if (search) {
              const input = sample.querySelector("input");
              if (!input) throw new Error("Missing search input");
              const css = getComputedStyle(input);
              const text = parseFloat(css.paddingLeft) + parseFloat(css.borderLeftWidth);
              if (Math.abs(text - edge - glyph.width - 8) > 0.5) errors.push(`${key} gap`);
            }
            if (login) {
              const target = sample.querySelector("button")?.getBoundingClientRect();
              if (
                !target ||
                target.width < 44 ||
                target.height !== box.height ||
                Math.abs(target.width - 2 * inset - glyph.width) > 0.5
              )
                errors.push(`${key} target`);
            }
          }
        }
        return errors;
      }, login);
      expect(failures, `${route} ${width}`).toEqual([]);
    }
    if (login) {
      const field = area.locator("input");
      const action = area.getByRole("button");
      await field.fill("example");
      await field.press("Tab");
      await expect(action).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(field).toHaveAttribute("type", "text");
      await page.keyboard.press("Tab");
      await expect(field).toHaveAttribute("type", "password");
    }
  }
});

test("labels, hints and validation keep the same rhythm when copy wraps", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/dev/ui");
  await page.getByRole("switch", { name: "Ukázat stavy" }).click();
  const input = page.getByRole("textbox", { name: "Název skupiny" });
  const group = page.locator(".ui-field").filter({ has: input });
  await expect(input).toHaveAccessibleDescription(/rozvrhu\. Zadejte název skupiny\./);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, density, gap, scale] of [
    [320, "compact", 4, "200%"],
    [400, "standard", 6, "100%"],
    [1280, "relaxed", 8, "100%"],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    const before = await group.evaluate(
      (field, { density, scale }) => {
        const root = document.documentElement;
        root.dataset.density = density;
        root.style.fontSize = scale;
        const nodes = ["label", "input", ".field-description", ".field-error"].map((selector) => {
          const node = field.querySelector(selector);
          if (!node) throw new Error(selector);
          return node;
        });
        const rects = nodes.map((node) => node.getBoundingClientRect());
        return {
          gaps: rects.slice(1).map((rect, i) => {
            const previous = rects[i];
            if (!previous) throw new Error("Missing preceding row");
            return rect.top - previous.bottom;
          }),
          lines: nodes
            .filter((node) => !node.matches("input"))
            .map((node) => {
              const css = getComputedStyle(node);
              return parseFloat(css.lineHeight) / parseFloat(css.fontSize);
            }),
          height: field.getBoundingClientRect().height,
        };
      },
      { density, scale },
    );
    expect(before.gaps).toEqual([gap, gap, gap]);
    for (const line of before.lines) expect(line).toBeCloseTo(1.4);
    await input.fill("A");
    await expect(group.getByRole("alert")).toHaveCount(0);
    await expect(input).toHaveAccessibleDescription(/rozvrhu\.$/);
    expect((await group.boundingBox())?.height).toBe(before.height);
    await input.clear();
    await expect(group.getByRole("alert")).toBeVisible();
    expect((await group.boundingBox())?.height).toBe(before.height);
  }
});

test("login reserves equal gaps above and below both inputs", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/v1/auth/methods", (route) =>
    route.fulfill({ json: { origin: "https://school.invalid", school: false, email: false } }),
  );
  const fields = page.locator("form .login-credentials .ui-field");
  for (const [width, density, gap] of [
    [320, "compact", 4],
    [400, "standard", 6],
    [1280, "relaxed", 8],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/login");
    await expect(fields).toHaveCount(2);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate((density) => {
      document.documentElement.dataset.density = density;
    }, density);
    const geometry = () =>
      fields.evaluateAll((fields) =>
        fields.map((field) => {
          const rect = (selector: string) => {
            const el = field.querySelector(selector);
            if (!el) throw new Error(selector);
            return el.getBoundingClientRect();
          };
          const input = rect("input");
          return {
            top: input.top,
            above: input.top - rect("label").bottom,
            below: rect(".ui-field-feedback").top - input.bottom,
          };
        }),
      );
    const initial = await geometry();
    for (const row of initial) expect([row.above, row.below]).toEqual([gap, gap]);
    await page.getByRole("button", { name: "Přihlásit se", exact: true }).click();
    await expect(fields.getByRole("alert")).toHaveCount(2);
    expect(await geometry()).toEqual(initial);
    await fields.first().locator("input").fill("test.teacher");
    await fields.last().locator("input").fill("example");
    await expect(fields.getByRole("alert")).toHaveCount(0);
    expect(await geometry()).toEqual(initial);
  }
});

test("raised actions move only the face and label, then recover after interruption", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/login");
  const button = page.locator('.login-fields button[type="submit"]').first();
  await button.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const position = () =>
    button.evaluate((el) => {
      const y = (style: CSSStyleDeclaration) => new DOMMatrixReadOnly(style.transform).m42;
      const label = el.querySelector(".button-content");
      if (!label) throw new Error("Missing button label");
      return {
        face: y(getComputedStyle(el, "::before")),
        edge: y(getComputedStyle(el, "::after")),
        label: y(getComputedStyle(label)),
        top: el.getBoundingClientRect().top,
      };
    });
  const rest = await position();
  expect(rest.edge).toBeGreaterThan(0);
  await button.hover();
  await expect.poll(async () => (await position()).face).toBeLessThan(0);
  await page.mouse.down();
  await expect.poll(async () => (await position()).face).toBeCloseTo(rest.edge);
  const pressed = await position();
  expect(pressed.label - rest.label).toBeCloseTo(rest.edge);
  expect(pressed.top).toBe(rest.top);
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await expect.poll(position).toEqual(rest);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button.hover();
  await expect.poll(position).toEqual(rest);
  await button.focus();
  await page.keyboard.down("Space");
  await expect.poll(async () => (await position()).face).toBeCloseTo(rest.edge);
  await page.keyboard.press("Tab");
  await page.keyboard.up("Space");
  await page.mouse.move(1, 1);
  await expect.poll(position).toEqual(rest);
});

test("a short tap completes both strokes without delaying the click", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/login");
  const button = page.locator('.login-fields button[type="submit"]').first();
  await button.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const events = await button.evaluate(async (element) => {
    const label = element.querySelector(".button-content");
    if (!label) throw new Error("Missing button label");
    const events: string[] = [];
    element.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        events.push("click");
      },
      { once: true },
    );
    label.addEventListener("transitionend", (event) => {
      if (event instanceof TransitionEvent && event.propertyName === "transform")
        events.push(String(Math.round(event.elapsedTime * 1000)));
    });
    const init = { bubbles: true, isPrimary: true, pointerId: 1, button: 0 };
    element.dispatchEvent(new PointerEvent("pointerdown", init));
    element.dispatchEvent(new PointerEvent("pointerup", init));
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    for (let i = 0; i < 80 && events.length < 3; i++) await new Promise(requestAnimationFrame);
    return events;
  });
  expect(events).toEqual(["click", "140", "220"]);
});
