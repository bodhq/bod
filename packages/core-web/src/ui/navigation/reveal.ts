import { observeScrollEdges } from "./scroll-edges";

// posouvame jen seznam, aby zustal na miste i okolni dialog
export function revealItem(
  container: HTMLElement,
  target: Element | null,
  axis: "vertical" | "horizontal",
) {
  if (!target?.isConnected || target.closest("[inert]")) return;
  const vertical = axis === "vertical";
  const size = vertical ? container.clientHeight : container.clientWidth;
  if (!size || (vertical ? container.scrollHeight : container.scrollWidth) <= size) return;
  const item = target.getBoundingClientRect();
  const bounds = container.getBoundingClientRect();
  // pri animaci nabidky jsou souradnice na obrazovce zmensene, posuv je v puvodnich pixelech
  const extent = vertical ? bounds.height : bounds.width;
  if (!extent) return;
  const scale = (vertical ? container.offsetHeight : container.offsetWidth) / extent;
  const itemSize = (vertical ? item.height : item.width) * scale;
  // nech vyber mimo prechod na okraji, dlouhe volbe ponech celou sirku
  const padding = getComputedStyle(container);
  const insetStart = vertical ? Math.max(0, -Number.parseFloat(padding.marginTop)) || 0 : 0;
  const insetEnd = vertical ? Math.max(0, -Number.parseFloat(padding.marginBottom)) || 0 : 0;
  const gap = Math.min(
    Number.parseFloat(vertical ? padding.scrollPaddingTop : padding.scrollPaddingLeft) -
      insetStart || 0,
    Math.max(0, Math.floor((size - insetStart - insetEnd - itemSize) / 2)),
  );
  const start =
    (vertical ? item.top - bounds.top : item.left - bounds.left) * scale -
    (vertical ? container.clientTop : container.clientLeft) -
    insetStart -
    gap;
  const end = start + itemSize + 2 * gap + insetStart + insetEnd - size;
  if ((start >= 0 && end <= 0) || (start <= 0 && end >= 0)) return;
  const delta = start < 0 ? Math.max(start, end) : Math.min(start, end);
  if (vertical) {
    container.scrollTop += delta;
  } else {
    container.scrollLeft += delta < 0 ? Math.floor(delta) : Math.ceil(delta);
  }
}

// aktivni vysledek se muze zmenit bez prekresleni seznamu
export function observeHighlightedItem(container: HTMLElement | null) {
  if (!container) return;
  const observer = new ResizeObserver(() => {
    revealItem(container, container.querySelector("[data-highlighted]"), "vertical");
  });
  observer.observe(container);
  const stop = observeScrollEdges(container);
  return () => {
    stop?.();
    observer.disconnect();
  };
}
