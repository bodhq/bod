import { type ReactNode, useEffect, useId, useRef } from "react";

import { useTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";
import { Button } from "../actions/Button";

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
  busy = false,
  presentation = "dialog",
  showCancel = false,
  cancelLabel,
  initialFocus = "first-control",
  size = "standard",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  busy?: boolean;
  presentation?: "dialog" | "drawer";
  showCancel?: boolean;
  cancelLabel?: string;
  initialFocus?: "first-control" | "title";
  size?: "compact" | "standard" | "wide";
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previousFocus = document.activeElement;
    if (open && !dialog.open) {
      dialog.showModal();
      if (initialFocus === "title") {
        titleRef.current?.focus({ preventScroll: true });
        dialog.scrollTop = 0;
      }
    } else if (!open && dialog.open) dialog.close();
    return () => {
      if (dialog.open) {
        dialog.close();
        if (previousFocus instanceof HTMLElement && !previousFocus.isConnected)
          document.getElementById("main-content")?.focus();
      }
    };
  }, [open, initialFocus]);
  return (
    <dialog
      ref={ref}
      data-presentation={presentation}
      data-size={size}
      style={open ? undefined : { display: "none" }}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onKeyDown={(event) => {
        if (event.key === "Tab" || event.key === "Escape") event.stopPropagation();
        if (event.key === "Tab") {
          const controls = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
            ),
          ).filter(
            (element) =>
              element.tabIndex >= 0 &&
              !element.matches(":disabled") &&
              element.getClientRects().length > 0,
          );
          const first = controls[0];
          const last = controls.at(-1);
          if (!first) {
            event.preventDefault();
            return;
          }
          if (
            event.shiftKey &&
            (document.activeElement === first || document.activeElement === event.currentTarget)
          ) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
        if (event.key === "Escape") {
          event.preventDefault();
          if (!busy) onClose();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className={cn("app-dialog", className)}
    >
      {open && (
        <>
          {presentation === "drawer" ? (
            <h2 id={titleId} ref={titleRef} tabIndex={-1} className="sr-only">
              {title}
            </h2>
          ) : (
            <div className="dialog-header">
              <h2 id={titleId} ref={titleRef} tabIndex={-1} className="dialog-title">
                {title}
              </h2>
            </div>
          )}
          {description && (
            <p id={descriptionId} className="dialog-description">
              {description}
            </p>
          )}
          {children}
          {showCancel && (
            <div className="dialog-actions">
              <Button variant="ghost" disabled={busy} onClick={onClose}>
                {cancelLabel ?? t("common.cancel")}
              </Button>
            </div>
          )}
        </>
      )}
    </dialog>
  );
}
