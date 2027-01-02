import { playMotion } from "../motion";

// Měříme před vykreslením změněného obsahu. Samotná animace výšky
// nemění DOM, takže nespustí další měření v každém snímku.
export function observeSurfaceHeight(panel: HTMLElement) {
  let width = panel.offsetWidth;
  let height = panel.offsetHeight;
  let motion: Animation | undefined;
  let held = false;
  const release = () => {
    motion?.cancel();
    motion = undefined;
    if (held) panel.style.removeProperty("height");
    held = false;
  };
  const update = () => {
    if (!panel.isConnected || !panel.offsetWidth || panel.hasAttribute("data-exiting")) return;
    const current = motion?.playState === "running" ? panel.offsetHeight : height;
    release();
    const sameWidth = width === panel.offsetWidth;
    width = panel.offsetWidth;
    height = panel.offsetHeight;
    if (!sameWidth || !current || current === height || panel.hasAttribute("data-constrained"))
      return;
    // Krátký stav načítání nesmí způsobit pohyb tam a zpět.
    if (height < current && panel.querySelector('.ui-loading[aria-busy="true"]')) {
      held = true;
      height = current;
      panel.style.height = `${current}px`;
      return;
    }
    motion = playMotion(
      panel,
      [{ height: `${current}px` }, { height: `${height}px` }],
      "surface",
      "glide",
    );
  };
  const reset = () => {
    release();
    width = panel.offsetWidth;
    height = panel.offsetHeight;
  };
  const observer = new MutationObserver(update);
  // Akce v patičce se při otevření připojí portálem až po těle.
  // Po synchronním připojení portálu zachytíme i data načtená před dalším snímkem.
  let disposed = false;
  const start = () => {
    if (disposed) return;
    reset();
    observer.observe(panel, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["hidden", "open", "aria-expanded", "data-constrained"],
    });
  };
  // Kotvená nabídka získá rozměry až po umístění do horní vrstvy.
  if (panel instanceof HTMLDialogElement) queueMicrotask(start);
  else requestAnimationFrame(start);
  window.addEventListener("resize", reset);
  panel.addEventListener("load", update, true);
  return () => {
    disposed = true;
    observer.disconnect();
    window.removeEventListener("resize", reset);
    panel.removeEventListener("load", update, true);
    release();
  };
}
