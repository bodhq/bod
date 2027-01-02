import sheetStyles from "./permanent-print.css?inline";

// meritko se odvozuje od tiskove plochy, ne od velikosti okna nahledu
export function fitPermanentSheet(pages: HTMLElement) {
  const view = pages.ownerDocument.defaultView;
  if (!view) return;
  const page = view.getComputedStyle(pages);
  const pageHeight =
    (pages.dataset.orientation === "rotated" ? pages.clientWidth : pages.clientHeight) -
    Number.parseFloat(page.paddingTop) -
    Number.parseFloat(page.paddingBottom);
  if (pageHeight <= 0) return;
  for (const sheet of pages.querySelectorAll<HTMLElement>(".permanent-sheet")) {
    sheet.style.removeProperty("--sheet-scale");
    const height = sheet.scrollHeight;
    if (height > pageHeight + 1)
      sheet.style.setProperty("--sheet-scale", String(pageHeight / (height + 2)));
  }
}

// tiskove okno prebere pouze sazbu dokumentu a kanonicke svetle tokeny
export async function printPermanentTimetable(content: HTMLElement, title: string) {
  const target = window.open("", "_blank");
  if (!target) return false;
  target.opener = null;
  target.focus();
  const doc = target.document;
  doc.open();
  doc.write("<!doctype html><html><head></head><body></body></html>");
  doc.close();
  doc.title = title;
  doc.documentElement.lang = document.documentElement.lang;
  const base = doc.createElement("base");
  base.href = location.origin;
  doc.head.append(base);
  const tokens = getComputedStyle(document.documentElement);
  for (const name of [
    "--bod-light-surface",
    "--bod-light-text",
    "--bod-light-text-muted",
    "--bod-light-border",
    "--bod-light-muted",
    "--font-jakarta",
  ])
    doc.documentElement.style.setProperty(name, tokens.getPropertyValue(name));
  const style = doc.createElement("style");
  // pravidlo pro vsechny stranky patri jen do samostatneho tiskoveho okna
  const orientation = content.dataset.orientation === "landscape" ? "landscape" : "portrait";
  style.textContent = `@page { size: A4 ${orientation}; margin: 0; } body { margin: 0; } ${sheetStyles}`;
  doc.head.append(style);
  const pages = doc.importNode(content, true);
  const frame = doc.createElement("main");
  frame.className = "permanent-print-frame";
  frame.append(pages);
  doc.body.append(frame);
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    try {
      const family = tokens
        .getPropertyValue("--font-jakarta")
        .trim()
        .replace(/^["']|["']$/g, "");
      if (family) {
        // biome-ignore lint/style/noRestrictedGlobals: lokalni pismo pro vlozeni do tisku
        const response = await fetch("/fonts/plus-jakarta-sans.ttf", { signal: controller.signal });
        if (response.ok) {
          const font = await new FontFace(family, await response.arrayBuffer(), {
            weight: "100 900",
          }).load();
          doc.fonts.add(font);
        }
      }
      // biome-ignore lint/style/noRestrictedGlobals: lokalni logo pro vlozeni do tisku
      const logo = await fetch("/brand/logo-black.svg", { signal: controller.signal });
      if (logo.ok) {
        const source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(await logo.text())}`;
        for (const image of doc.images) image.src = source;
      }
    } catch {
      // nedostupny font nesmi zabranit tisku, zustane systemova zaloha
    } finally {
      window.clearTimeout(timeout);
    }
    if (target.closed) return true;
    for (const image of [...doc.images]) if (!image.src.startsWith("data:image/")) image.remove();
    doc.body.getBoundingClientRect();
    await doc.fonts.ready;
    await Promise.all([...doc.images].map((image) => image.decode().catch(() => undefined)));
    fitPermanentSheet(pages);
    if (!target.closed) {
      target.focus();
      target.print();
    }
    return true;
  } catch (error) {
    target.close();
    throw error;
  }
}
