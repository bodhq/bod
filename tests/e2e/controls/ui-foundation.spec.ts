import { expect, test } from "@playwright/test";

import { openLoginForMeasurement } from "../support/login-layout";

test.use({ colorScheme: "light" });

test("the public entry waits for the session without showing school navigation", async ({
  page,
}) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let checks = 0;
  await page.route("**/api/v1/auth/me", async (route) => {
    checks++;
    await pending;
    await route.fulfill({ status: 401, json: { error: { code: "AUTH_UNAUTHENTICATED" } } });
  });
  await page.setViewportSize({ width: 400, height: 850 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const header = page.locator(".ui-entry-header");
  const start = await header.boundingBox();
  try {
    await expect(page.locator(".auth-preview [role=status]")).toBeVisible();
    await expect(page.locator(".app-shell")).toHaveCount(0);
    await expect(page.locator(".login-panel")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('input[name="username"]')).toBeVisible();
  await expect(header.getByRole("img")).toHaveCount(1);
  await expect(page.locator(".login-scene .ui-logo")).toHaveCount(1);
  expect((await header.boundingBox())?.y).toBe(start?.y);
  expect(checks).toBe(1);
});

test("a rejected public methods request keeps password login usable without retrying", async ({
  page,
}) => {
  let checks = 0;
  await page.route("**/api/v1/auth/methods", (route) => {
    checks++;
    return route.fulfill({ status: 401, json: { error: { code: "AUTH_UNAUTHENTICATED" } } });
  });
  await page.goto("/login");
  await expect.poll(() => checks).toBe(1);
  const username = page.locator('input[name="username"]');
  await username.fill("synthetic");
  await page.keyboard.press("Tab");
  await expect(page.locator('input[name="password"]')).toBeEnabled();
  await expect(username).toHaveValue("synthetic");
  expect(checks).toBe(1);
});

test("login and activation fit the phone without an extra scroll range", async ({ page }) => {
  await page.route("**/api/v1/auth/methods", (route) =>
    route.fulfill({
      json: { origin: new URL(route.request().url()).origin, school: false, email: false },
    }),
  );
  for (const path of ["/login", "/activate"]) {
    await page.goto(path);
    await page.locator(".login-main input").first().waitFor();
    await page.addStyleTag({ content: ":root { --bod-safe-top: 47px; --bod-safe-bottom: 32px; }" });
    await page.evaluate(() => document.fonts.ready);
    for (const height of [700, 750, 780]) {
      await page.setViewportSize({ width: 390, height });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
        .toBe(height);
    }
    await page.setViewportSize({ width: 320, height: 410 });
    const lastAction = page.locator(".login-recovery a").last();
    await lastAction.scrollIntoViewIfNeeded();
    await expect(lastAction).toBeInViewport({ ratio: 1 });
  }
});

test("account forms keep one raised submit and flat alternative routes", async ({ page }) => {
  // Secondary school address offers device login without an origin-bound passkey.
  await page.route("**/api/v1/auth/methods", (route) =>
    route.fulfill({ json: { origin: "https://school.invalid", school: false, email: false } }),
  );
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/login");
  for (const [path, count] of [
    ["/login", 2],
    ["/activate", 1],
    ["/password-reset", 2],
  ] as const) {
    if (path !== "/login") await page.locator(`a[href="${path}"]`).click();
    const panel = page.locator(".login-panel");
    await expect(panel.locator(".ui-button")).toHaveCount(1);
    await expect(panel.locator('button[type="submit"]')).toHaveAttribute("data-variant", "primary");
    if (path === "/login") {
      await expect(panel.getByRole("link", { name: "Zapomenuté heslo" })).toHaveAttribute(
        "href",
        "/password-reset",
      );
    }
    const alternatives = panel.locator(".login-recovery");
    await expect(alternatives.locator(".ui-navigation-button")).toHaveCount(count);
    await expect(alternatives).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
      await expect
        .poll(() =>
          panel.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return Math.abs(rect.left + rect.width / 2 - document.documentElement.clientWidth / 2);
          }),
        )
        .toBeLessThan(1);
      const stacked = width === 390 && path === "/login";
      await expect
        .poll(
          () =>
            alternatives.evaluate((element) => {
              const controls = Array.from(element.querySelectorAll<HTMLElement>("button, a"));
              return {
                rows: new Set(controls.map((control) => control.offsetTop)).size,
                touch: controls.every((control) => control.offsetHeight >= 44),
                fullWidth: controls.every((control) => control.offsetWidth === element.clientWidth),
              };
            }),
          { message: `${path} at ${width}px` },
        )
        .toEqual({
          rows: stacked ? 2 : 1,
          touch: true,
          fullWidth: count === 1 || stacked,
        });
    }
    if (path === "/password-reset") {
      const email = panel.locator('input[name="email"]');
      await email.fill("test@example.org");
      await alternatives.getByRole("button").click();
      await page.setViewportSize({ width: 320, height: 568 });
      const token = panel.locator('input[name="token"]');
      await expect(token).toBeFocused();
      const overflow = () =>
        page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      await expect.poll(overflow).toBe(0);
      await token.fill("x".repeat(60));
      await panel.locator('button[type="submit"]').click();
      await expect(panel.locator('input[name="password"]')).toBeFocused();
      await expect.poll(overflow).toBe(0);
      await expect(panel.locator('input[autocomplete="new-password"]')).toHaveCount(2);
      await expect(alternatives.locator(".ui-navigation-button")).toHaveCount(2);
      await alternatives.getByRole("button").click();
      await expect(token).toHaveValue("x".repeat(60));
      await alternatives.getByRole("button").click();
      await expect(email).toHaveValue("test@example.org");
      await expect(email).toBeFocused();
    }
    if (path !== "/login") await alternatives.locator('a[href="/login"]').click();
  }
});

test("keyboard focus preserves the rounded action face, edge and footprint", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  const button = page.getByRole("button", { name: "Přihlásit se" });
  await expect(button).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    document.documentElement.dataset.corners = "round";
  });
  const geometry = () =>
    button.evaluate((el) => {
      if (!(el instanceof HTMLElement)) throw new Error("Expected an HTML button");
      const face = getComputedStyle(el, "::before");
      const edge = getComputedStyle(el, "::after");
      return {
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
        radius: getComputedStyle(el).borderTopLeftRadius,
        face: face.borderTopLeftRadius,
        edge: edge.borderTopLeftRadius,
        depth: new DOMMatrixReadOnly(edge.transform).m42,
      };
    });
  const before = await geometry();
  expect(before.radius).toBe(before.face);
  expect(before.radius).toBe(before.edge);
  expect(parseFloat(before.radius)).toBeGreaterThanOrEqual(22);
  expect(before.depth).toBeGreaterThan(0);
  await page.locator("input[autocomplete=current-password]").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Zobrazit heslo" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Zapomenuté heslo" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  const ring = await button.evaluate((el) => {
    const edge = getComputedStyle(el, "::after");
    return [edge.outlineStyle, edge.outlineWidth];
  });
  expect(ring).toEqual(["solid", "2px"]);
  expect(await geometry()).toEqual(before);
});

test("shared form styles survive stylesheet ordering and theme changes", async ({ page }) => {
  await page.goto("/login");
  const mark = page.locator(".ui-entry-header").getByRole("img", { name: "Logo bod", exact: true });
  const light = mark.locator(".ui-logo-light");
  const dark = mark.locator(".ui-logo-dark");
  await expect(mark).toBeVisible();
  await expect(light).toHaveAttribute("href", "/brand/logo-black.svg");
  await expect(dark).toHaveAttribute("href", "/brand/logo-white.svg");
  await expect(light).toBeVisible();
  await expect(dark).toBeHidden();
  await expect(mark).toHaveAttribute("viewBox", "0 0 270 160");
  const username = page.getByRole("textbox", { name: "Uživatelské jméno" });
  await expect(username).toHaveCSS("padding-top", "8px");
  await expect(username).toHaveCSS("border-top-width", "1px");
  await username.focus();
  await expect(username).toHaveCSS("outline-width", "2px");
  await expect(username).toHaveCSS("outline-style", "solid");
  await expect(username).not.toHaveCSS("outline-color", "rgba(0, 0, 0, 0)");
  const button = page.getByRole("button", { name: "Přihlásit se" });
  await expect(button).toHaveAttribute("data-variant", "primary");
  await expect(button).toHaveCSS("padding-top", "8px");
  expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  const initialSize = await mark.boundingBox();
  await page.getByRole("button", { name: "Přepnout motiv" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(dark).toBeVisible();
  await expect(light).toBeHidden();
  expect(await mark.boundingBox()).toEqual(initialSize);
  const palette = await page.evaluate(() => {
    const probe = document.createElement("span");
    document.body.append(probe);
    const color = (token: string) => {
      probe.style.backgroundColor = `var(${token})`;
      return getComputedStyle(probe).backgroundColor;
    };
    const result = { canvas: color("--bod-dark-canvas"), input: color("--field-surface") };
    probe.remove();
    return result;
  });
  expect(palette.canvas).not.toBe("rgba(0, 0, 0, 0)");
  expect(palette.input).not.toBe(palette.canvas);
  await expect(page.locator("body")).toHaveCSS("background-color", palette.canvas);
  await expect(username).toHaveCSS("background-color", palette.input);
});

test("login keeps its layout during validation, submission and recovery", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/auth/login", async (route) => {
    await pending;
    await route.abort("failed");
  });
  await openLoginForMeasurement(page);
  const form = page.locator("form");
  const username = form.getByLabel("Uživatelské jméno");
  const password = form.getByLabel("Heslo", { exact: true });
  const submit = form.getByRole("button", { name: "Přihlásit se" });
  await expect(username).toBeVisible();
  const layout = () =>
    Promise.all(
      [
        page.locator(".login-panel"),
        username,
        password,
        submit,
        page.locator(".login-recovery"),
        page.locator(".ui-entry-header"),
      ].map((el) => el.boundingBox()),
    );
  const initial = await layout();
  await submit.click();
  await expect(username).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(form.getByRole("alert")).toHaveCount(2);
  await expect(username).toHaveAccessibleDescription("Zadejte uživatelské jméno.");
  await expect(password).toHaveAccessibleDescription("Zadejte heslo.");
  expect(await layout()).toEqual(initial);
  await username.fill("x");
  await expect(username).toHaveAccessibleDescription(/3 až 64 znaků/);
  expect(await layout()).toEqual(initial);
  await username.fill("test@example");
  await expect(username).toHaveAccessibleDescription(/podtržítko/);
  expect(await layout()).toEqual(initial);
  await username.fill("test.teacher");
  await expect(form.getByRole("alert")).toHaveCount(1);
  expect(await layout()).toEqual(initial);
  await password.fill("test-password");
  await expect(form.getByRole("alert")).toHaveCount(0);
  expect(await layout()).toEqual(initial);
  try {
    await submit.click();
    await expect(submit).toHaveAttribute("aria-busy", "true");
    expect(await layout()).toEqual(initial);
  } finally {
    release();
  }
  await expect(form.getByRole("alert")).toBeVisible();
  await expect(submit).toBeEnabled();
  expect(await layout()).toEqual(initial);
  await password.fill("corrected-password");
  await expect(form.getByRole("alert")).toHaveCount(0);
  expect(await layout()).toEqual(initial);
});

test("login assets are public while account pages stay protected", async ({ page }) => {
  await page.goto("/login");
  for (const asset of ["/brand/logo-black.svg", "/brand/logo-white.svg"]) {
    const response = await page.request.get(asset);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("image/svg+xml");
  }
  const font = await page.request.get("/fonts/plus-jakarta-sans.ttf");
  expect(font.status()).toBe(200);
  expect((await font.body()).subarray(0, 4)).toEqual(Buffer.from([0, 1, 0, 0]));
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: "AUTH_UNAUTHENTICATED", message: "Přihlášení je vyžadováno." } },
    }),
  );
  await page.goto("/brand-private");
  await expect(page.getByRole("heading", { name: /404/ })).toBeVisible();
  await expect(page.locator(".app-shell")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Přihlásit se" })).toHaveAttribute("href", "/login");
  for (const path of ["/app/settings/profile", "/app/brand-private"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("textbox", { name: "Uživatelské jméno" })).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("textbox", { name: "Uživatelské jméno" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test("login keeps the form stable as the glass background moves and honors reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openLoginForMeasurement(page);
  const glass = page.locator(".login-glass");
  const canvas = glass.locator("canvas");
  const form = page.locator("form");
  await expect(glass).toHaveAttribute("aria-hidden", "true");
  const before = await form.boundingBox();
  const accelerated = await page.evaluate(() =>
    Boolean(
      document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true }),
    ),
  );
  if (accelerated) {
    await expect(canvas).toBeVisible();
    const first = await canvas.screenshot();
    await page.mouse.move(1100, 300);
    await expect.poll(async () => first.equals(await canvas.screenshot())).toBe(false);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvas).toHaveCount(0);
  await expect(glass).toBeVisible();
  expect(await form.boundingBox()).toEqual(before);
  const image = await glass.evaluate((el) => getComputedStyle(el).backgroundImage);
  const assetUrl = image.match(/^url\(["']?(.+?)["']?\)$/)?.[1];
  if (!assetUrl) throw new Error("Missing static glass background");
  const texture = await page.request.get(assetUrl);
  expect(texture.status()).toBe(200);
  expect(texture.headers()["content-type"]).toContain("image/webp");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => {
    localStorage.setItem(
      "bod-appearance-storage",
      JSON.stringify({ state: { reduceMotion: true }, version: 1 }),
    );
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await expect(glass).toBeVisible();
  await expect(canvas).toHaveCount(0);
  await expect(glass).toHaveCSS("background-image", /glass-(dark|light)\.webp/);
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(glass).toHaveCSS("background-image", /glass-light\.webp/);
  await expect(glass).toHaveCSS("rotate", "180deg");
  await expect(glass).toHaveCSS("right", "0px");
  await expect(glass).toHaveCSS("top", "0px");
  await page.getByRole("button", { name: "Přepnout motiv" }).click();
  await expect(glass).toHaveCSS("background-image", /glass-dark\.webp/);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(glass).toHaveCSS("rotate", "none");
  await expect(glass).toHaveCSS("bottom", "0px");
  await expect(glass).toHaveCSS("left", "0px");
  await expect(canvas).toHaveCount(0);
});

test("appearance is normalized before the app loads and after migration", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("theme", "dark");
    localStorage.setItem(
      "bod-appearance-storage",
      JSON.stringify({
        version: 0,
        state: {
          density: "obsolete",
          accentColor: "purple",
          textSize: 0,
          corners: null,
          highContrast: "false",
          reduceMotion: true,
          stripedRows: false,
        },
      }),
    );
  });
  // bez externich skriptu pracuje jen uvodni skript z hlavicky dokumentu
  await page.route("**/*", (route) =>
    route.request().resourceType() === "script" ? route.abort() : route.continue(),
  );
  await page.goto("/login");
  await expect(page.locator(".login-panel")).toHaveCount(0);
  const checkAppearance = async () => {
    const root = page.locator("html");
    await expect(root).toHaveClass(/\bdark\b/);
    await expect(root).toHaveAttribute("data-density", "standard");
    await expect(root).toHaveAttribute("data-accent", "purple");
    await expect(root).toHaveAttribute("data-text-size", "md");
    await expect(root).toHaveAttribute("data-corners", "soft");
    await expect(root).toHaveAttribute("data-high-contrast", "false");
    await expect(root).toHaveAttribute("data-reduce-motion", "true");
    await expect(root).toHaveAttribute("data-row-guides", "plain");
  };
  await checkAppearance();
  await page.unroute("**/*");
  await page.reload();
  await expect(page.locator(".login-panel h1")).toBeVisible();
  await checkAppearance();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("bod-appearance-storage") ?? "null"),
  );
  expect(saved).toMatchObject({
    version: 1,
    state: { density: "standard", accentColor: "purple", reduceMotion: true, stripedRows: false },
  });
});
