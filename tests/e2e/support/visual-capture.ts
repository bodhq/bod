import { expect, type Locator, type Page, test } from "@playwright/test";

export async function capture(target: Locator, theme: string) {
  const page = target.page();
  await page.evaluate(async (theme) => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle("dark", theme === "dark");
    root.classList.toggle("light", theme === "light");
    root.style.colorScheme = theme;
    // document.images nezahrnuje sklo nacitane z CSS az po prepnuti motivu
    const glass = document.querySelector(".specimen-glass");
    if (glass) {
      const background = getComputedStyle(glass).backgroundImage;
      const url = background.match(/^url\(["']?(.+?)["']?\)$/)?.[1];
      if (!url?.endsWith(`/glass-${theme}.webp`)) throw new Error("Missing theme artwork");
      const image = new Image();
      image.src = url;
      await image.decode();
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, theme);
  return target.screenshot({ animations: "disabled", caret: "hide" });
}

// dvojice se ulozi pouze na vyzadani v mistni diagnostice ukázky
async function review(expected: Buffer, actual: Buffer, label: string) {
  if (process.env.CI || process.env.BOD_E2E_DIAGNOSTICS !== "1") return;
  const figures = [expected, actual].map(
    (image, index) =>
      `<figure><figcaption>${index ? "Pracovní kopie" : "Předloha"}</figcaption>
     <img alt="" src="data:image/png;base64,${image.toString("base64")}"></figure>`,
  );
  const html = `<!doctype html><html lang="cs"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
    <title>Porovnání vzhledu</title><style>
    body{font:600 16px system-ui;color-scheme:light dark;display:flex;gap:16px;margin:16px}
    figure{margin:0}figcaption{margin-bottom:12px}img{display:block}
    </style><body>${figures.join("")}</body></html>`;
  await test.info().attach(label, { body: Buffer.from(html), contentType: "text/html" });
}

export async function compare(page: Page, expected: Buffer, actual: Buffer, label: string) {
  if (expected.equals(actual)) return;
  const difference = await page.evaluate(
    async (images) => {
      const [before, after] = await Promise.all(
        images.map(async (source) => {
          const image = new Image();
          image.src = `data:image/png;base64,${source}`;
          await image.decode();
          return image;
        }),
      );
      if (!before || !after) throw new Error("Missing screenshot");
      const { width, height } = before;
      if (width !== after.width || height !== after.height)
        return { expected: [width, height], actual: [after.width, after.height] };
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Missing canvas");
      function pixels(context: CanvasRenderingContext2D, image: HTMLImageElement) {
        context.clearRect(0, 0, width, height);
        context.drawImage(image, 0, 0);
        return new Uint32Array(context.getImageData(0, 0, width, height).data.buffer);
      }
      const a = pixels(ctx, before);
      const b = pixels(ctx, after);
      let count = 0;
      const bounds = { left: width, top: height, right: 0, bottom: 0 };
      for (let i = 0; i < a.length; i++) {
        if (a[i] === b[i]) continue;
        count++;
        const x = i % width;
        const y = Math.floor(i / width);
        bounds.left = Math.min(bounds.left, x);
        bounds.top = Math.min(bounds.top, y);
        bounds.right = Math.max(bounds.right, x);
        bounds.bottom = Math.max(bounds.bottom, y);
      }
      return count ? { count, bounds } : null;
    },
    [expected.toString("base64"), actual.toString("base64")],
  );
  if (difference) await review(expected, actual, label);
  expect.soft(difference, label).toBeNull();
}
