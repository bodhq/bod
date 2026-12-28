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
    if (!panel.clientHeight || getComputedStyle(header).position === "absolute") return;
    // pri nedostatku mista na pole s popiskem posouvame vsechny tri casti spolecne
    const available = panel.clientHeight - header.offsetHeight - (footer?.offsetHeight ?? 0);
    const minimum = 8 * Number.parseFloat(getComputedStyle(panel).fontSize);
    const together = available < Math.min(content.scrollHeight, minimum);
    panel.toggleAttribute("data-scroll-all", together);
    revealFocus();
  };
  const observer = new ResizeObserver(layout);
  for (const element of [panel, header, footer, content]) {
    if (element) observer.observe(element, { box: "border-box" });
  }
  panel.addEventListener("focusin", revealFocus);
  return () => {
    panel.removeEventListener("focusin", revealFocus);
    stopPanel?.();
    stopContent?.();
    observer.disconnect();
    panel.removeAttribute("data-scroll-all");
  };
}
