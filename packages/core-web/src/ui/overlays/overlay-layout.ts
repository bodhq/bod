import { revealItem } from "../navigation/reveal";
import { observeScrollEdges } from "../navigation/scroll-edges";

// obsah lezi mezi zahlavim a akcemi dialogu nebo vyberu data
export function observeOverlayContent(content: HTMLElement | null) {
  const panel = content?.parentElement;
  const header = content?.previousElementSibling;
  const sibling = content?.nextElementSibling;
  const footer = sibling instanceof HTMLElement ? sibling : undefined;
  if (!content || !panel || !(header instanceof HTMLElement)) return;

  const stopContent = observeScrollEdges(content);
  const stopPanel = observeScrollEdges(panel);
  const revealFocus = () => {
    const active = panel.ownerDocument.activeElement;
    if (!active || active === panel || active.closest('dialog, [role="dialog"]') !== panel) return;
    const area = panel.hasAttribute("data-scroll-all") ? panel : content;
    if (!area.contains(active)) return;
    const field = active.closest(".ui-field");
    revealItem(area, field && field.clientHeight <= area.clientHeight ? field : active, "vertical");
  };
  const layout = () => {
    // Pozastavený dialog během zavírání mění rozměry. Zachovej jeho oblast posuvu.
    if (panel instanceof HTMLDialogElement && !panel.open) return;
    if (!panel.clientHeight || getComputedStyle(header).position === "absolute") return;
    // pri nedostatku mista na pole s popiskem posouvame vsechny tri casti spolecne
    const available = panel.clientHeight - header.offsetHeight - (footer?.offsetHeight ?? 0);
    const minimum = 8 * Number.parseFloat(getComputedStyle(panel).fontSize);
    const limit = panel.hasAttribute("data-scroll-all") ? available : content.clientHeight;
    const together = available < minimum && content.scrollHeight > limit + 1;
    if (content.classList.contains("dialog-content")) {
      content.style.setProperty("--under-start", `${header.offsetHeight}px`);
      content.style.setProperty("--under-end", `${footer?.offsetHeight ?? 0}px`);
    }
    panel.toggleAttribute("data-scroll-all", together);
    revealFocus();
  };
  // Přepnutí posuvu mění i rozměry sledovaného obsahu. Zápis patří až
  // za aktuální cyklus měření, jinak WebKit zahodí další změny velikosti.
  let frame = 0;
  const observer = new ResizeObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      layout();
    });
  });
  for (const element of [panel, header, footer, content]) {
    if (element) observer.observe(element, { box: "border-box" });
  }
  layout();
  panel.addEventListener("focusin", revealFocus);
  return () => {
    panel.removeEventListener("focusin", revealFocus);
    stopPanel?.();
    stopContent?.();
    observer.disconnect();
    cancelAnimationFrame(frame);
    panel.removeAttribute("data-scroll-all");
  };
}
