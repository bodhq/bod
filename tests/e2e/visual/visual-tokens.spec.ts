import { expect, test } from "@playwright/test";

import { openControls } from "../support/controls";

// ocekavane rozmery jsou nezavisle na implementaci, aby test odhalil i posun cele stupnice
const densities = {
  compact: [4, 6, 8, 12, 44],
  standard: [6, 8, 12, 16, 44],
  relaxed: [8, 10, 16, 20, 48],
};

const typography = {
  display: 64,
  hero: 96,
  page: 32,
  title: 26,
  section: 20,
  emphasis: 18,
  body: 16,
  control: 16,
  navigation: 15,
  small: 14,
  caption: 14,
};

const durations = {
  instant: 80,
  fast: 130,
  control: 170,
  surface: 220,
  spatial: 300,
  sidebar: 380,
  scene: 480,
};

test("visual rules · independent dimensions and type scale", async ({ page }) => {
  await openControls(page);
  const field = page.locator(".ui-form-grid input.ui-control").first();
  await field.waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 400, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const failures = await field.evaluate(
      (input, { densities, typography }) => {
        const root = document.documentElement;
        const errors: string[] = [];
        const probe = document.createElement("div");
        const rulers = new Map<string, HTMLElement>();
        probe.style.cssText =
          "position:fixed;visibility:hidden;pointer-events:none;padding:0;border:0";
        document.body.append(probe);
        root.style.fontSize = "100%";
        const names = ["field-gap", "related-gap", "group-gap", "content-gap", "control-size"];
        function check(label: string, actual: number, expected: number) {
          if (!(Math.abs(actual - expected) < 0.1))
            errors.push(`${label} expected ${expected}px, measured ${actual}px`);
        }
        const theme = getComputedStyle(root);
        for (const [name, value] of Object.entries({
          regular: 400,
          medium: 500,
          semibold: 600,
          strong: 660,
          bold: 720,
          leading: 1.55,
        })) {
          const key = `--bod-type-${name}`;
          check(key, Number.parseFloat(theme.getPropertyValue(key)), value);
        }
        for (const [density, sizes] of Object.entries(densities)) {
          const control = sizes[4];
          if (!control) throw new Error("Missing control size");
          for (const corners of ["subtle", "soft", "round"]) {
            Object.assign(root.dataset, { density, corners });
            const radius = corners === "round" ? control / 2 : corners === "soft" ? 12 : 4;
            const prefix = `${density}/${corners}`;
            const lengths: Record<string, number> = {
              ...Object.fromEntries(names.map((name, i) => [name, sizes[i]])),
              "track-inset": 6,
              "menu-inset": 12,
              "control-gap": 8,
              "radius-control": radius,
              "radius-track": radius + 6,
              "radius-group": radius + 6,
              "radius-menu": radius + 13,
              ...Object.fromEntries(
                Object.entries(typography).map(([name, value]) => [`bod-type-${name}`, value]),
              ),
            };
            // vsechny delky merime v jednom rozvrzeni
            if (!rulers.size)
              for (const name of Object.keys(lengths)) {
                const ruler = document.createElement("div");
                ruler.style.width = `var(--${name}, 0px)`;
                rulers.set(name, ruler);
                probe.append(ruler);
              }
            for (const [name, ruler] of rulers)
              check(
                `${prefix} --${name}`,
                ruler.getBoundingClientRect().width,
                lengths[name] ?? Number.NaN,
              );
            const style = getComputedStyle(input);
            check(`${prefix} input height`, input.getBoundingClientRect().height, control);
            check(`${prefix} input radius`, Number.parseFloat(style.borderTopLeftRadius), radius);
            check(`${prefix} input type`, Number.parseFloat(style.fontSize), typography.control);
          }
        }
        probe.remove();
        return errors.slice(0, 12);
      },
      { densities, typography },
    );
    expect(failures, `viewport ${width}`).toEqual([]);
  }
});

test("visual rules · motion durations and both reduced motion paths", async ({ page }) => {
  await openControls(page);
  const action = page.locator(".ui-button").first();
  await action.waitFor();
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    for (const override of [false, true]) {
      const reduced = override || reducedMotion === "reduce";
      const measured = await action.evaluate(
        (button, { override, durations }) => {
          const root = document.documentElement;
          root.dataset.reduceMotion = String(override);
          const values: Record<string, number> = {};
          for (const name of Object.keys(durations)) {
            // rezim omezeni pohybu vypina i samotny prechod, overime nezavisle hodnotu tokenu
            const token = getComputedStyle(root).getPropertyValue(`--bod-motion-${name}`).trim();
            values[name] = token.endsWith("ms")
              ? Number.parseFloat(token)
              : Number.parseFloat(token) * 1000;
          }
          const layers = [null, "::before", "::after"].map((pseudo) => {
            const style = getComputedStyle(button, pseudo);
            return {
              pseudo,
              durations: style.transitionDuration
                .split(",")
                .map((value) => Number.parseFloat(value) * 1000),
            };
          });
          return { values, layers };
        },
        { override, durations },
      );
      for (const [name, duration] of Object.entries(durations)) {
        expect(
          measured.values[name],
          `${reducedMotion} override=${override} motion-${name}`,
        ).toBeCloseTo(reduced ? 0 : duration, 2);
      }
      for (const layer of measured.layers) {
        const label = `button${layer.pseudo ?? ""} ${reducedMotion} override=${override}`;
        if (reduced) expect(Math.max(...layer.durations), label).toBe(0);
        else expect(Math.max(...layer.durations), label).toBeGreaterThan(0);
      }
    }
  }
});

test("entry fields and submit actions share the related spacing at every density", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 757 });
  await page.goto("/login");
  const fields = page.locator("form .login-credentials");
  await expect(fields.locator("input")).toHaveCount(2);
  for (const [density, [, related]] of Object.entries(densities)) {
    const gaps = await fields.evaluate((group, density) => {
      document.documentElement.dataset.density = density;
      const [username, password] = group.children;
      const submit = group.nextElementSibling;
      if (!username || !password || !submit) throw new Error("Missing credentials");
      const labelGap = (field: Element) => {
        const label = field.querySelector("label");
        const input = field.querySelector("input");
        if (!label || !input) throw new Error("Missing field");
        const text = document.createRange();
        text.selectNodeContents(label);
        return input.getBoundingClientRect().top - text.getBoundingClientRect().bottom;
      };
      return [
        labelGap(username) - labelGap(password),
        password.getBoundingClientRect().top - username.getBoundingClientRect().bottom,
        submit.getBoundingClientRect().top - password.getBoundingClientRect().bottom,
      ];
    }, density);
    expect(gaps, density).toEqual([0, related, related]);
  }
});
