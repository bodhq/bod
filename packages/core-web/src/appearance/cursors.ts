// Export z brand/graphics/products/cursors. Souřadnice zůstávají v CSS px i na Retina.
import design from "./cursors.json";

const { size: cursorSize, weight, halo, cursors } = design;
type CursorShape = { outline: string; detail?: string; fill?: string };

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
  // Držíme dekódované obrázky i pro stavy, na které uživatel zatím nenajel.
  let loaded: HTMLImageElement[] = [];
  let revision = 0;
  function update() {
    const style = getComputedStyle(root);
    const base = style.getPropertyValue("--color-text-primary").trim();
    const edge = style.getPropertyValue("--theme-surface-0").trim();
    const accent = style.getPropertyValue("--color-brand-base").trim();
    const mix = `color-mix(in srgb, ${base} 92%, ${accent})`;
    const ink = CSS.supports("color", mix) ? mix : base;
    const key = `${ink}:${edge}`;
    if (!base || !edge || palette === key) return;
    palette = key;
    const request = ++revision;
    const retina = CSS.supports("cursor", 'image-set(url("cursor.png") 1x) 1 1, auto');
    const images: HTMLImageElement[] = [];
    const properties = new Map<string, string>();
    for (const [name, shape] of Object.entries(cursors)) {
      const normal = raster(shape, 1, ink, edge);
      if (!normal) {
        palette = "";
        return;
      }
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
    void Promise.all(images.map((image) => image.decode())).then(
      () => {
        if (request !== revision) return;
        loaded = images;
        for (const [property, value] of properties) root.style.setProperty(property, value);
        root.dataset.cursorsReady = "true";
      },
      () => {
        // Neúplná sada nesmí přepsat poslední funkční motiv.
        if (request === revision) palette = "";
      },
    );
  }
  update();
  const observer = new MutationObserver(update);
  observer.observe(root, {
    attributes: true,
    attributeFilter: ["class", "data-theme", "data-accent", "data-high-contrast"],
  });
  return () => {
    revision++;
    loaded.length = 0;
    observer.disconnect();
  };
}
