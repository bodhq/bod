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
  // nech vyber mimo prechod na okraji, dlouhe volbe ponech celou sirku
  const gap = vertical
    ? 0
    : Math.min(
        Number.parseFloat(getComputedStyle(container).scrollPaddingLeft) || 0,
        Math.max(0, Math.floor((size - item.width) / 2)),
      );
  const start = vertical ? item.top - bounds.top : item.left - bounds.left - gap;
  const end = vertical ? item.bottom - bounds.top - size : item.right - bounds.left - size + gap;
  if ((start >= 0 && end <= 0) || (start <= 0 && end >= 0)) return;
  const delta = start < 0 ? Math.max(start, end) : Math.min(start, end);
  if (vertical) {
    const padding = getComputedStyle(container);
    const gap =
      Number.parseFloat(delta < 0 ? padding.scrollPaddingTop : padding.scrollPaddingBottom) || 0;
    container.scrollTop +=
      delta + Math.sign(delta) * Math.max(0, Math.min(gap, size - item.height));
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
  return () => observer.disconnect();
}
