export function tabStops(container: HTMLElement) {
  const elements = container.querySelectorAll<HTMLElement>(
    'button, a[href], input, select, textarea, summary, [contenteditable="true"], [tabindex]',
  );
  return Array.from(elements).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(":disabled") &&
      !element.closest('[inert], [aria-hidden="true"], [popover]:not(:popover-open)') &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility === "visible",
  );
}

export function firstControl(container: HTMLElement) {
  const controls = tabStops(container);
  return (
    controls.find((element) => element.matches("[autofocus], [data-initial-focus]")) ??
    controls.find((element) => !element.classList.contains("dialog-content"))
  );
}

// po odmitnuti zustava fokus na odeslani nebo se ztrati pri zakazani tlacitka
export function focusDialogError(alert: HTMLElement | null) {
  const dialog = alert?.closest<HTMLDialogElement>("dialog[open]");
  if (!alert || !dialog) return;
  const frame = requestAnimationFrame(() => {
    if (!dialog.open || !alert.isConnected || dialog.inert) return;
    const active = document.activeElement;
    const submit =
      active?.matches('[type="submit"], [data-submit-action]') &&
      active.closest("dialog") === dialog;
    if (active !== document.body && active !== dialog && !submit) return;
    const invalid = tabStops(dialog).find((element) => element.matches('[aria-invalid="true"]'));
    if (!invalid) alert.tabIndex = -1;
    const target = invalid ?? alert;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest", behavior: "instant" });
  });
  return () => cancelAnimationFrame(frame);
}
