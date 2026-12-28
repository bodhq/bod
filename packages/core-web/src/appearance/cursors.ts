import { type CursorShape, cursorSize, cursors } from "./cursor-geometry";

// rastr pripravime pouze pri zmene vzhledu, pohyb i prepinani zajistuje prohlizec
function raster(shape: CursorShape, scale: number, ink: string, edge: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = cursorSize * scale;
  const pen = canvas.getContext("2d");
  if (!pen) return;
  pen.scale(scale, scale);
  pen.lineCap = pen.lineJoin = "round";
  const path = new Path2D(shape.outline);
  const detail = shape.detail && new Path2D(shape.detail);
  const weight = 1.5;
  const halo = 1;
  pen.strokeStyle = edge;
  pen.lineWidth = shape.fill === "ink" ? 2 * halo : weight + 2 * halo;
  pen.stroke(path);
  if (!shape.fill && detail) pen.stroke(detail);
  if (shape.fill) {
    pen.fillStyle = shape.fill === "paper" ? edge : ink;
    pen.fill(path);
  }
  pen.strokeStyle = ink;
  pen.lineWidth = weight;
  if (shape.fill !== "ink") pen.stroke(path);
  if (detail) pen.stroke(detail);
  const image = new Image();
  image.src = canvas.toDataURL();
  return image;
}

export function observeCursors() {
  const root = document.documentElement;
  let palette = "";
  function update() {
    const style = getComputedStyle(root);
    const base = style.getPropertyValue("--color-text-primary").trim();
    const edge = style.getPropertyValue("--theme-surface-0").trim();
    const accent = style.getPropertyValue("--color-brand-base").trim();
    const mix = `color-mix(in srgb, ${base} 92%, ${accent})`;
    const ink = CSS.supports("color", mix) ? mix : base;
    const enabled = root.dataset.cursor === "bod";
    const key = `${ink}:${edge}:${enabled}`;
    if (!base || !edge || palette === key) return;
    palette = key;
    const retina = CSS.supports("cursor", 'image-set(url("cursor.png") 1x) 1 1, auto');
    const images: HTMLImageElement[] = [];
    const properties = new Map<string, string>();
    for (const [name, shape] of Object.entries(cursors)) {
      // pro systemovy kurzor staci nahled v nastaveni
      if (!enabled && !["arrow", "link", "text"].includes(name)) continue;
      const normal = raster(shape, 1, ink, edge);
      if (!normal) continue;
      const large = retina && raster(shape, 2, ink, edge);
      images.push(normal);
      if (large) images.push(large);
      const url = `url("${normal.src}")`;
      const image = large ? `image-set(${url} 1x, url("${large.src}") 2x)` : url;
      const tip = shape.tip.join(" ");
      properties.set(`--cursor-${name}-image`, image);
      const primary = `var(--cursor-${name}-image) ${tip}`;
      properties.set(`--cursor-${name}-value`, large ? `${primary}, ${url} ${tip}` : primary);
    }
    // motiv vymenime najednou az po dekodovani, starsi pozadavek nesmi prepsat novejsi
    void Promise.allSettled(images.map((image) => image.decode())).then(() => {
      if (palette !== key) return;
      for (const [property, value] of properties) root.style.setProperty(property, value);
    });
  }
  update();
  const observer = new MutationObserver(update);
  observer.observe(root, {
    attributes: true,
    attributeFilter: ["class", "data-theme", "data-accent", "data-cursor", "data-high-contrast"],
  });
  return () => {
    palette = "";
    observer.disconnect();
  };
}
