import { expect, test } from "@playwright/test";

import { accentOptions } from "../../../packages/core-web/src/ui/styles/accents";
import { contrast } from "../support/contrast";
import { openControls } from "../support/controls";

test("semantic colors stay readable across themes, accents and contrast settings", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openControls(page);
  await page.locator(".ui-form-grid").first().waitFor();
  const checks = await page.evaluate((accents) => {
    const root = document.documentElement;
    // Canvas převádí i OKLCH a color-mix do společného prostoru sRGB.
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Missing canvas");
    const probe = document.createElement("span");
    document.body.append(probe);
    const samples: { label: string; ink: number[]; surface: number[]; minimum: number }[] = [];
    for (const theme of ["light", "dark"])
      for (const highContrast of ["false", "true"])
        for (const accent of accents) {
          Object.assign(root.dataset, { theme, highContrast, accent });
          root.classList.toggle("dark", theme === "dark");
          const colors = new Map<string, number[]>();
          const rgb = (token: string) => {
            const previous = colors.get(token);
            if (previous !== undefined) return previous;
            if (!getComputedStyle(root).getPropertyValue(token).trim()) throw new Error(token);
            probe.style.color = `var(${token})`;
            ctx.fillStyle = getComputedStyle(probe).color;
            ctx.clearRect(0, 0, 1, 1);
            ctx.fillRect(0, 0, 1, 1);
            const pixel = ctx.getImageData(0, 0, 1, 1).data;
            if (pixel[3] !== 255) throw new Error(token);
            const value = Array.from(pixel.slice(0, 3));
            colors.set(token, value);
            return value;
          };
          function check(ink: string, surface: string, minimum = 4.5) {
            samples.push({
              label: [theme, highContrast, accent, ink, surface].join(" "),
              ink: rgb(ink),
              surface: rgb(surface),
              minimum,
            });
          }
          for (const bg of ["--theme-surface-0", "--theme-surface-100", "--color-input-face"]) {
            for (const ink of [
              "--color-text-primary",
              "--color-text-secondary",
              "--color-brand-accessible",
              "--status-destructive",
              "--status-info",
              "--status-warning",
              "--status-success",
            ])
              check(ink, bg);
            check("--theme-border-strong", bg, 3);
          }
          check("--color-brand-text", "--color-brand-base");
          check("--selection-text", "--selection-background");
          check("--status-destructive", "--status-danger-background");
          check("--color-text-primary", "--control-hover");
          check("--control-focus", "--color-input-face", 3);
        }
    probe.remove();
    return samples;
  }, accentOptions);
  expect(checks).toHaveLength(accentOptions.length * 2 * 2 * 29);
  for (const sample of checks)
    expect(contrast(sample.ink, sample.surface), sample.label).toBeGreaterThanOrEqual(
      sample.minimum,
    );
});
