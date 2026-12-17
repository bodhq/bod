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
