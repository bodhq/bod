type Shape = {
  tip: [number, number];
  outline: string;
  detail?: string;
  style?: "stroke" | "outline";
};

const arrow = "M1.4 2.2Q1.2 1 2.3 1.8L15 12Q15.9 12.8 14.7 12.9L8 13.3 4.3 18.9Q3.6 20 3.4 18.7Z";
const shapes: Record<string, Shape> = {
  arrow: { tip: [1, 1], outline: arrow },
  link: {
    tip: [9, 2],
    style: "outline",
    outline:
      "M8 12 7.2 3.8C7 1.6 10 1.2 10.3 3.4L11 8Q13 7 14 8.6Q16 8 17 10Q19.4 10 19 13L18.6 16Q18.4 17 17 19H9L3.5 12.6C2 10.7 4 9 5.8 10.3Z",
    detail: "M11 8l.2 2M14 8.6l.1 2M17 10v1.5",
  },
  text: {
    tip: [11, 11],
    style: "stroke",
    outline: "M8.5 3.5H13.5M11 3.5V18.5M8.5 18.5H13.5",
  },
  zoom: {
    tip: [9, 9],
    style: "stroke",
    outline: "M15.5 9A6.5 6.5 0 1 1 2.5 9A6.5 6.5 0 1 1 15.5 9ZM13.6 13.6L18.5 18.5",
    detail: "M6.6 9H11.4M9 6.6V11.4",
  },
  grab: {
    tip: [11, 11],
    style: "outline",
    outline:
      "M6.7 12 4.8 6Q4.2 3.5 7 4L9.1 9 8.7 3.4C8.5 1.3 11.6 1.2 11.7 3.3L12.1 8.4 13.2 4C13.8 2 16.4 2.8 16 4.8L15.3 9.5 17 6.8C18 5 20.5 6.3 19.8 8L18 15Q17.8 16 16 19H9L2.5 12C1 10.3 3.1 8.8 4.7 10Z",
  },
  grabbing: {
    tip: [11, 11],
    style: "outline",
    outline:
      "M5.5 11V8C5.5 6 8 5.6 9 7C9.4 4.7 12.2 4.6 12.6 6.4Q15.2 5 16 7.6Q19 7 19 10V13Q19 15 16 18H9L3.4 12.5C2 10.6 4 9.5 5.5 11Z",
    detail: "M9 7v2.5M12.6 6.4v3M16 7.6v2.6M5.5 11l2 1.8",
  },
  blocked: {
    tip: [11, 11],
    style: "stroke",
    outline: "M19 11A8 8 0 1 1 3 11A8 8 0 1 1 19 11M5.5 5.5L16.5 16.5",
  },
  progress: { tip: [11, 11], style: "stroke", outline: "M18 11A7 7 0 1 1 11 4" },
  move: {
    tip: [11, 11],
    style: "stroke",
    outline: "M11 2V20M2 11H20M8 5L11 2 14 5M8 17L11 20 14 17M5 8L2 11 5 14M17 8L20 11 17 14",
  },
};

// rastr pripravime pouze pri zmene vzhledu, pohyb i prepinani zajistuje prohlizec
function raster(shape: Shape, scale: number, ink: string, edge: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 22 * scale;
  const pen = canvas.getContext("2d");
  if (!pen) return;
  pen.scale(scale, scale);
  pen.lineCap = pen.lineJoin = "round";
  const path = new Path2D(shape.outline);
  const detail = shape.detail && new Path2D(shape.detail);
  pen.strokeStyle = edge;
  pen.lineWidth = shape.style ? 3.4 : 2.4;
  pen.stroke(path);
  if (shape.style === "stroke" && detail) pen.stroke(detail);
  if (shape.style !== "stroke") {
    pen.fillStyle = shape.style === "outline" ? edge : ink;
    pen.fill(path);
  }
  if (shape.style) {
    pen.strokeStyle = ink;
    pen.lineWidth = shape.style === "outline" || detail ? 1.45 : 1.6;
    pen.stroke(path);
  }
  if (detail) {
    pen.lineWidth = 1.3;
    pen.stroke(detail);
  }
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
    const mix = `color-mix(in srgb, ${base} 88%, ${accent})`;
    const ink = CSS.supports("color", mix) ? mix : base;
    const enabled = root.dataset.cursor === "bod";
    const key = `${ink}:${edge}:${enabled}`;
    if (!base || !edge || palette === key) return;
    palette = key;
    const retina = CSS.supports("cursor", 'image-set(url("cursor.png") 1x) 1 1, auto');
    const images: HTMLImageElement[] = [];
    const properties = new Map<string, string>();
    for (const [name, shape] of Object.entries(shapes)) {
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
    attributeFilter: ["class", "data-theme", "data-accent", "data-cursor"],
  });
  return () => {
    palette = "";
    observer.disconnect();
  };
}
