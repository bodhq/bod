import { useCallback, useRef } from "react";

// spolecna kamera prezije vymenu obsahu. meri pouze rozlozeni bez vstupnich animaci.
export function useGlassFocus() {
  const lastTop = useRef(0);
  const focus = useCallback((content: HTMLDivElement | null) => {
    const scene = content?.parentElement;
    const stage = scene?.parentElement;
    const glass = stage?.querySelector<HTMLElement>(".live-stack");
    if (!content || !scene || !stage || !glass) return;
    let ready = 0;
    const frame = () => {
      lastTop.current = scene.offsetTop + content.offsetTop;
      const target = content.querySelector<HTMLElement>(".live-qr, .live-orbit") ?? scene;
      const size = Math.min(target.offsetWidth, target.offsetHeight);
      let x = target.offsetWidth / 2;
      let y = target.offsetHeight / 2;
      let node: HTMLElement | null = target;
      while (node && node !== stage) {
        x += node.offsetLeft;
        y += node.offsetTop;
        node = node.offsetParent as HTMLElement | null;
      }
      glass.style.setProperty("--center-x", `${x}px`);
      glass.style.setProperty("--center-y", `${y}px`);
      glass.style.setProperty("--magnification", String(size / Math.max(1, glass.offsetWidth)));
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
  return { focus, lastTop };
}
