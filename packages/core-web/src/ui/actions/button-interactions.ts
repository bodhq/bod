const buttonSprings = {
  press: { stiffness: 10000, damping: 200, initialVelocity: 42 },
  release: { stiffness: 650, damping: 44 },
} as const;

export function bindButtonInteractions(root: Document = document) {
  const springs = new WeakMap<HTMLElement, { position: number; velocity: number; lift: number }>();
  const active = new Set<HTMLElement>();
  const hover = root.defaultView?.matchMedia("(hover: hover) and (pointer: fine)");
  const reducedMotion = root.defaultView?.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let lastTime = 0;
  let pointerPressed: HTMLElement | null = null;
  let keyboardPressed: HTMLElement | null = null;

  const buttonAt = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>(".ui-button") : null;
  const available = (button: HTMLElement) => !button.matches(":disabled, [aria-disabled='true']");
  const restingPosition = (button: HTMLElement) => {
    if (button.matches("[aria-pressed='true'], [aria-busy='true']")) return 1;
    return available(button) ? 0 : 0.5;
  };

  const tick = (time: number) => {
    const elapsed = Math.max(0, Math.min((time - lastTime) / 1000, 0.032));
    const reduced = reducedMotion?.matches || root.documentElement.dataset.reduceMotion === "true";
    lastTime = time;
    for (const button of active) {
      const spring = springs.get(button);
      if (!spring) continue;
      if (!button.isConnected) {
        active.delete(button);
        continue;
      }
      const depth = 1;
      const held = button.matches(
        "[aria-pressed='true'], [aria-busy='true'], [data-pointer-pressed='true'], [data-keyboard-pressed='true']",
      );
      const target = held
        ? depth
        : !available(button)
          ? depth / 2
          : !reduced && hover?.matches && button.matches(":hover")
            ? -spring.lift
            : 0;
      if (reduced) {
        spring.position = target;
        spring.velocity = 0;
      } else {
        // pritlak ma pevny doraz; navrat zachovava rychlost tlumene pruziny
        const { stiffness, damping } = held ? buttonSprings.press : buttonSprings.release;
        let remaining = elapsed;
        while (remaining > 0) {
          const step = Math.min(remaining, 0.004);
          spring.velocity +=
            (stiffness * (target - spring.position) - damping * spring.velocity) * step;
          spring.position += spring.velocity * step;
          if (spring.position > depth) {
            spring.position = depth;
            spring.velocity = Math.min(spring.velocity, 0);
          }
          remaining -= step;
        }
      }
      button.style.setProperty("--button-travel", `calc(var(--button-depth) * ${spring.position})`);
      if (Math.abs(spring.position - target) < 0.005 && Math.abs(spring.velocity) < 0.05) {
        spring.position = target;
        spring.velocity = 0;
        button.style.setProperty("--button-travel", `calc(var(--button-depth) * ${target})`);
        active.delete(button);
      }
    }
    frame = active.size ? requestAnimationFrame(tick) : 0;
  };

  const animate = (button: HTMLElement, pressing = false) => {
    if (!button.isConnected) return;
    const previous = springs.get(button);
    const position = previous?.position ?? restingPosition(button);
    const style = getComputedStyle(button);
    const depth = Number.parseFloat(style.getPropertyValue("--button-depth"));
    const lift = depth > 0 ? Number.parseFloat(style.getPropertyValue("--button-lift")) / depth : 0;
    // i stisk a uvolneni mezi dvema snimky predaji pruzine rychlost
    const velocity = pressing
      ? buttonSprings.press.initialVelocity * (1 - position)
      : active.has(button)
        ? (previous?.velocity ?? 0)
        : 0;
    springs.set(button, { position, lift, velocity });
    button.style.setProperty("--button-travel", `calc(var(--button-depth) * ${position})`);
    button.dataset.buttonMotion = "spring";
    active.add(button);
    if (!frame) {
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };
  const release = () => {
    for (const button of [pointerPressed, keyboardPressed]) {
      if (!button) continue;
      button.removeAttribute("data-pointer-pressed");
      button.removeAttribute("data-keyboard-pressed");
      if (!active.has(button)) animate(button);
    }
    pointerPressed = null;
    keyboardPressed = null;
  };
  const point = (event: PointerEvent) => {
    const button = buttonAt(event.target);
    if (!button || button.contains(event.relatedTarget as Node | null)) return;
    if (event.pointerType === "touch") return;
    if (!active.has(button)) animate(button);
    if (button === pointerPressed)
      button.dataset.pointerPressed = String(event.type === "pointerover");
  };
  const pressPointer = (event: PointerEvent) => {
    if (event.button !== 0) return;
    release();
    const button = buttonAt(event.target);
    if (!button || !available(button)) return;
    animate(button, true);
    pointerPressed = button;
    button.dataset.pointerPressed = "true";
  };
  const pressKey = (event: KeyboardEvent) => {
    if (event.repeat || event.defaultPrevented) return;
    const button = buttonAt(event.target);
    if (!button || !available(button)) return;
    if (event.key !== "Enter" && !(event.key === " " && button instanceof HTMLButtonElement))
      return;
    release();
    animate(button, true);
    keyboardPressed = button;
    button.dataset.keyboardPressed = "true";
  };
  const releaseKey = (event: KeyboardEvent) => {
    if (keyboardPressed && (event.key === "Enter" || event.key === " ")) release();
  };
  const releaseFocus = (event: FocusEvent) => {
    if (keyboardPressed && event.target === keyboardPressed) release();
  };
  // po prevzeti polohy zustava pruzina jedinym vlastnikem pohybu i pri zmene stavu
  const states = new MutationObserver((changes) => {
    for (const { target } of changes) {
      if (target instanceof HTMLElement && target.matches(".ui-button")) animate(target);
      else if (target instanceof HTMLFieldSetElement)
        for (const button of target.querySelectorAll<HTMLElement>(".ui-button")) animate(button);
    }
  });
  states.observe(root, {
    subtree: true,
    attributes: true,
    attributeFilter: ["disabled", "aria-disabled", "aria-pressed", "aria-busy"],
  });
  const resetClosed = (event: Event) => {
    if ((event as ToggleEvent).newState !== "closed" || !(event.target instanceof Element)) return;
    for (const button of event.target.querySelectorAll<HTMLElement>(
      "[data-button-motion='spring']",
    )) {
      const position = restingPosition(button);
      springs.set(button, { position, velocity: 0, lift: 0 });
      button.style.setProperty("--button-travel", `calc(var(--button-depth) * ${position})`);
      button.removeAttribute("data-pointer-pressed");
      button.removeAttribute("data-keyboard-pressed");
      active.delete(button);
      if (pointerPressed === button) pointerPressed = null;
      if (keyboardPressed === button) keyboardPressed = null;
    }
  };
  root.addEventListener("toggle", resetClosed, true);
  root.addEventListener("pointerover", point);
  root.addEventListener("pointerout", point);
  root.addEventListener("pointerdown", pressPointer);
  root.addEventListener("pointerup", release);
  root.addEventListener("pointercancel", release);
  root.addEventListener("keydown", pressKey);
  root.addEventListener("keyup", releaseKey);
  root.addEventListener("focusout", releaseFocus);
  root.defaultView?.addEventListener("blur", release);
  return () => {
    states.disconnect();
    root.removeEventListener("toggle", resetClosed, true);
    release();
    cancelAnimationFrame(frame);
    root.removeEventListener("pointerover", point);
    root.removeEventListener("pointerout", point);
    root.removeEventListener("pointerdown", pressPointer);
    root.removeEventListener("pointerup", release);
    root.removeEventListener("pointercancel", release);
    root.removeEventListener("keydown", pressKey);
    root.removeEventListener("keyup", releaseKey);
    root.removeEventListener("focusout", releaseFocus);
    root.defaultView?.removeEventListener("blur", release);
    for (const button of root.querySelectorAll<HTMLElement>("[data-button-motion]")) {
      button.removeAttribute("data-button-motion");
      button.style.removeProperty("--button-travel");
    }
  };
}
