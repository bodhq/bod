import { useCallback } from "react";

// spolecna kamera prezije vymenu obsahu. meri pouze rozlozeni bez vstupnich animaci.
export function useGlassFocus() {
  return useCallback((content: HTMLDivElement | null) => {
    const scene = content?.parentElement;
    const stage = scene?.parentElement;
    const glass = stage?.querySelector<HTMLElement>(".live-stack");
    if (!content || !scene || !stage || !glass) return;
    let ready = 0;
    let lastX: number | undefined;
    let lastY: number | undefined;
    let lastRatio: number | undefined;
    const frame = () => {
      const target = content.querySelector<HTMLElement>(".live-qr, .live-orbit") ?? scene;
      // pred zapisem stylu dokonci vsechna mereni a omez velikost pozadi u dlouhych seznamu.
      const size = Math.min(target.offsetWidth, target.offsetHeight);
      const ratio = Math.min(1.5, size / Math.max(1, glass.offsetWidth));
      let x = target.offsetWidth / 2;
      let y = target.offsetHeight / 2;
      let node: HTMLElement | null = target;
      while (node && node !== stage) {
        x += node.offsetLeft;
        y += node.offsetTop;
        node = node.offsetParent as HTMLElement | null;
      }
      if (x === lastX && y === lastY && ratio === lastRatio) return;
      lastX = x;
      lastY = y;
      lastRatio = ratio;
      glass.style.setProperty("--center-x", `${x}px`);
      glass.style.setProperty("--center-y", `${y}px`);
      glass.style.setProperty("--magnification", String(ratio));
      if (!ready && glass.dataset.ready === undefined) {
        ready = requestAnimationFrame(() => {
          glass.dataset.ready = "";
        });
      }
    };
    const observer = new ResizeObserver(frame);
    observer.observe(scene);
    observer.observe(stage);
    observer.observe(content);
    observer.observe(glass);
    return () => {
      cancelAnimationFrame(ready);
      observer.disconnect();
    };
  }, []);
}
