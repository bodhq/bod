// poloha a prechody patri css. i stisk kratsi nez snimek musi byt videt,
// ale zruseni, ztrata fokusu a zavreni vrstvy maji prednost pred odezvou.
export function bindButtonInteractions(root: Document = document) {
  const view = root.defaultView;
  const reduced = view?.matchMedia("(prefers-reduced-motion: reduce)");
  let current: HTMLElement | null = null;
  let pointer: number | null = null;
  let key: string | null = null;
  let frame = 0;
  let released = false;

  const reset = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    current?.removeAttribute("data-pointer-pressed");
    current?.removeAttribute("data-keyboard-pressed");
    current = null;
    pointer = key = null;
    released = false;
  };

  const start = (target: EventTarget | null, input: number | string) => {
    reset();
    const button = target instanceof Element ? target.closest<HTMLElement>(".ui-button") : null;
    if (!button || button.matches(":disabled, [aria-disabled='true']")) return;
    current = button;
    if (typeof input === "number") {
      pointer = input;
      button.dataset.pointerPressed = "true";
    } else {
      key = input;
      button.dataset.keyboardPressed = "true";
    }
    if (reduced?.matches || root.documentElement.dataset.reduceMotion === "true") return;
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (released) reset();
      });
    });
  };

  const release = () => {
    if (frame) released = true;
    else reset();
  };
  const down = (event: PointerEvent) => {
    if (event.button === 0 && event.isPrimary !== false) start(event.target, event.pointerId ?? 0);
  };
  const up = (event: PointerEvent) => {
    if (pointer === (event.pointerId ?? 0)) release();
  };
  const cancel = (event: PointerEvent) => {
    if (pointer === (event.pointerId ?? 0)) reset();
  };
  const move = (event: PointerEvent) => {
    if (!current || released || pointer !== (event.pointerId ?? 0)) return;
    if (!(event.target instanceof Node) || !current.contains(event.target)) return;
    if (event.relatedTarget instanceof Node && current.contains(event.relatedTarget)) return;
    current.dataset.pointerPressed = String(event.type === "pointerover");
  };
  const pressKey = (event: KeyboardEvent) => {
    if (event.repeat || event.defaultPrevented) return;
    if (event.key === "Enter" || (event.key === " " && event.target instanceof HTMLButtonElement))
      start(event.target, event.key);
  };
  const releaseKey = (event: KeyboardEvent) => {
    if (key === event.key) release();
  };
  const blur = (event: FocusEvent) => {
    if (key && current === event.target) reset();
  };
  const close = (event: Event) => {
    if (
      (event as ToggleEvent).newState === "closed" &&
      event.target instanceof Element &&
      event.target.contains(current)
    )
      reset();
  };

  const controller = new AbortController();
  const options = { signal: controller.signal };
  root.addEventListener("toggle", close, { ...options, capture: true });
  root.addEventListener("pointerover", move, options);
  root.addEventListener("pointerout", move, options);
  root.addEventListener("pointerdown", down, options);
  root.addEventListener("pointerup", up, options);
  root.addEventListener("pointercancel", cancel, options);
  root.addEventListener("keydown", pressKey, options);
  root.addEventListener("keyup", releaseKey, options);
  root.addEventListener("focusout", blur, options);
  root.addEventListener("visibilitychange", reset, options);
  view?.addEventListener("blur", reset, options);
  return () => {
    controller.abort();
    reset();
  };
}
