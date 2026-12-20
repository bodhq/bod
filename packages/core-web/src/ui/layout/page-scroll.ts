export function resetPageScroll(element: HTMLElement | null) {
  const main = element?.closest<HTMLElement>(".app-main");
  if (!main) return;
  const view = main.ownerDocument.defaultView;
  if (view?.scrollY) view.scrollTo({ top: 0, behavior: "instant" });
  main.scrollTo?.(0, 0);
}
