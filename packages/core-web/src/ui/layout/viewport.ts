export function viewportInsets(style: CSSStyleDeclaration | undefined, minimum: number) {
  const edge = (side: string) =>
    Math.max(minimum, Number.parseFloat(style?.getPropertyValue(`--bod-safe-${side}`) ?? "") || 0);
  return { top: edge("top"), right: edge("right"), bottom: edge("bottom"), left: edge("left") };
}

// pri pohybu list safari a klavesnice muze prijit vic udalosti v jednom snimku
export function observeViewport(
  measure: () => void,
  onPageScroll?: (event: Event) => boolean,
  elements?: readonly (Element | null)[],
) {
  const viewport = window.visualViewport;
  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  };
  // Spouštěč, nabídka i okno mohou změnit velikost současně. Zápis rozměrů
  // odložíme mimo cyklus ResizeObserver a sloučíme do jednoho snímku.
  const observer = elements ? new ResizeObserver(schedule) : undefined;
  for (const element of elements ?? []) {
    if (element) observer?.observe(element);
  }
  const scroll = (event: Event) => {
    if (onPageScroll?.(event)) schedule();
  };
  window.addEventListener("resize", schedule);
  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", schedule);
  if (onPageScroll) document.addEventListener("scroll", scroll, true);
  return () => {
    observer?.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", schedule);
    viewport?.removeEventListener("resize", schedule);
    viewport?.removeEventListener("scroll", schedule);
    if (onPageScroll) document.removeEventListener("scroll", scroll, true);
  };
}

export function observeBarHeight(target: HTMLElement, bar: Element, property: `--${string}`) {
  const measure = () => {
    const height = `${bar.getBoundingClientRect().height}px`;
    if (target.style.getPropertyValue(property) !== height)
      target.style.setProperty(property, height);
  };
  measure();
  // zmena vysky listy meni i rozmery sledovaneho obsahu ve stejnem snimku
  let frame = 0;
  const observer = new ResizeObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  });
  observer.observe(bar, { box: "border-box" });
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    target.style.removeProperty(property);
  };
}
