import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";
import { PanelContent } from "../layout/Panel";
import { NavigationButton } from "../navigation/NavigationButton";
import { DialogActionsContext } from "./DialogActions";

// nativni navrat fokusu po odpojeni dialogu nemusi zachovat puvodni ovladac
function restoreFocus(previous: Element | null) {
  const target =
    previous instanceof HTMLElement &&
    previous !== document.body &&
    previous.isConnected &&
    previous.getClientRects().length &&
    !previous.matches(":disabled")
      ? previous
      : document.getElementById("main-content");
  target?.focus({ preventScroll: true });
}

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
  initialFocus = showCancel ? "title" : "first-control",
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
  size?: "compact" | "standard" | "wide" | "workspace";
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const animationRef = useRef<Animation | null>(null);
  const previousFocus = useRef<Element | null>(null);
  const [present, setPresent] = useState(open);
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const style = getComputedStyle(dialog);
    const duration = (token: string) => {
      const value = style.getPropertyValue(token).trim();
      return (Number.parseFloat(value) || 0) * (value.endsWith("ms") ? 1 : 1000);
    };
    const transform = style.transform;
    const opacity = style.opacity;
    animationRef.current?.cancel();
    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.reduceMotion === "true" ||
      typeof dialog.animate !== "function";
    const close = () => {
      dialog.close();
      setPresent(false);
      restoreFocus(previousFocus.current);
      previousFocus.current = null;
    };
    if (open) {
      const entering = !dialog.open;
      if (entering) {
        previousFocus.current = document.activeElement;
        dialog.showModal();
      }
      setPresent(true);
      dialog.dataset.state = "open";
      if (presentation === "dialog" && entering && !reduced) {
        animationRef.current = dialog.animate(
          [
            { opacity: 0, transform: "translateY(8px) scale(0.985)" },
            { opacity: 1, transform: "translateY(0) scale(1)" },
          ],
          { duration: duration("--bod-motion-surface"), easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
      }
      if (presentation === "drawer" && !reduced) {
        animationRef.current = dialog.animate(
          [
            {
              transform: entering ? "translateX(-100%)" : transform,
              opacity: entering ? 0.8 : opacity,
            },
            { transform: "translateX(0)", opacity: 1 },
          ],
          {
            duration: duration("--bod-motion-surface"),
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "both",
          },
        );
      }
      if (entering) {
        const controls = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            "button, a[href], input, select, textarea, [tabindex]",
          ),
        ).filter(
          (element) =>
            !element.classList.contains("dialog-content") &&
            element.tabIndex >= 0 &&
            !element.matches(":disabled") &&
            !element.closest('[inert], [aria-hidden="true"]') &&
            element.getClientRects().length > 0,
        );
        const target =
          initialFocus === "title"
            ? titleRef.current
            : (controls.find((element) => element.hasAttribute("autofocus")) ??
              controls[0] ??
              titleRef.current);
        target?.focus({ preventScroll: true });
        dialog.scrollTop = 0;
      }
    } else if (dialog.open) {
      dialog.dataset.state = "closing";
      if (presentation === "drawer" && !reduced) {
        const animation = dialog.animate(
          [
            { transform, opacity },
            { transform: "translateX(-100%)", opacity: 0.8 },
          ],
          {
            duration: duration("--bod-motion-fast"),
            easing: "cubic-bezier(0.4, 0, 1, 1)",
            fill: "both",
          },
        );
        animationRef.current = animation;
        void animation.finished
          .then(() => {
            if (animationRef.current === animation) close();
          })
          .catch(() => {});
      } else close();
    }
  }, [open, initialFocus, presentation]);
  useEffect(() => {
    const dialog = ref.current;
    if (!open || initialFocus !== "first-control" || !footer || !dialog?.open) return;
    if (
      document.activeElement === dialog ||
      document.activeElement === titleRef.current ||
      !dialog.contains(document.activeElement)
    ) {
      footer
        .querySelector<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled)")
        ?.focus({ preventScroll: true });
    }
  }, [footer, open, initialFocus]);
  useEffect(() => {
    const dialog = ref.current;
    return () => {
      animationRef.current?.cancel();
      if (dialog?.open) dialog.close();
      if (previousFocus.current) {
        restoreFocus(previousFocus.current);
        previousFocus.current = null;
      }
    };
  }, []);
  return (
    <dialog
      ref={ref}
      data-presentation={presentation}
      data-size={size}
      style={open || present ? undefined : { display: "none" }}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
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
              !element.closest('[inert], [aria-hidden="true"]') &&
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
          const popover = event.currentTarget.querySelector<HTMLElement>(":popover-open");
          if (popover) {
            popover.hidePopover();
            return;
          }
          if (!busy) onClose();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className={cn("app-dialog", className)}
    >
      {(open || present) && (
        <>
          {presentation === "drawer" ? (
            <h2 id={titleId} ref={titleRef} tabIndex={-1} className="sr-only">
              {title}
            </h2>
          ) : (
            <div className="dialog-header">
              <div className="dialog-heading">
                <h2 id={titleId} ref={titleRef} tabIndex={-1} className="dialog-title">
                  {title}
                </h2>
                {showCancel && (
                  <NavigationButton
                    aria-label={cancelLabel ?? t("common.close")}
                    title={cancelLabel ?? t("common.close")}
                    disabled={busy}
                    onClick={onClose}
                  >
                    <X aria-hidden="true" />
                  </NavigationButton>
                )}
              </div>
            </div>
          )}
          {presentation === "drawer" ? (
            children
          ) : (
            // biome-ignore lint/a11y/noNoninteractiveTabindex: posuvna oblast musi byt pristupna klavesnici i bez formularovych poli
            <section className="dialog-content" aria-labelledby={titleId} tabIndex={0}>
              {description && (
                <p id={descriptionId} className="dialog-description">
                  {description}
                </p>
              )}
              <DialogActionsContext.Provider value={footer}>
                <PanelContent>{children}</PanelContent>
              </DialogActionsContext.Provider>
            </section>
          )}
          {presentation === "dialog" && <div ref={setFooter} className="dialog-footer" />}
        </>
      )}
    </dialog>
  );
}
