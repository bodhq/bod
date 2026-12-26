// prekryv patri jen na okraj, za kterym pokracuje seznam
export function observeScrollEdges(list: HTMLElement | null) {
  if (!list) return;
  const update = () => {
    const remaining = list.scrollHeight - list.clientHeight;
    list.toggleAttribute("data-fade-top", remaining > 1 && list.scrollTop > 1);
    list.toggleAttribute("data-fade-bottom", remaining > 1 && remaining - list.scrollTop > 1);
  };

  const stop = observeListSize(list, update);
  return () => {
    stop();
    list.removeAttribute("data-fade-top");
    list.removeAttribute("data-fade-bottom");
  };
}

// zmena polozek muze ovlivnit rozsah posuvu i pri stejne velikosti seznamu
export function observeListSize(list: HTMLElement, update: () => void, frame?: HTMLElement) {
  // vyska skupiny se meni i pri nezmenene vysce okna seznamu
  const sizes = new ResizeObserver(update);
  const observeRows = () => {
    sizes.disconnect();
    sizes.observe(list);
    if (frame) sizes.observe(frame);
    for (const row of list.children) sizes.observe(row);
  };
  const rows = new MutationObserver(observeRows);
  rows.observe(list, { childList: true });
  observeRows();
  list.addEventListener("scroll", update, { passive: true });
  return () => {
    rows.disconnect();
    sizes.disconnect();
    list.removeEventListener("scroll", update);
  };
}
