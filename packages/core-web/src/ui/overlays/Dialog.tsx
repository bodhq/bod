import { X } from "lucide-react";
import {
  createContext,
  type ReactElement,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { useTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";
import { PanelContent } from "../layout/Panel";
import { observeViewport } from "../layout/viewport";
import { NavigationButton } from "../navigation/NavigationButton";
import { DialogActionsContext } from "./DialogActions";
import { firstControl, tabStops } from "./focus";
import { observeOverlayContent } from "./overlay-layout";
import { observeSurfaceHeight } from "./surface-height";
import { registerDialog, rememberDialogScroll } from "./useOverlayContainer";
import { useOverlayPresence } from "./useOverlayPresence";

// Vnořený dialog i detail v přepínatelném panelu musí přežít skrytí svého rodiče.
export const DialogPortalContext = createContext(false);
// oznameni sdili horni vrstvu, ale neprebira zavirani nabidky
const dismissiblePopover = ":popover-open:not(.ui-toaster)";

function onBackdrop(dialog: HTMLDialogElement, target: EventTarget, x: number, y: number) {
  if (dialog.dataset.size === "viewer") {
    return (
      target === dialog || (target instanceof Element && target.hasAttribute("data-viewer-space"))
    );
  }
  if (target !== dialog) return false;
  const box = dialog.getBoundingClientRect();
  return x < box.left || x >= box.right || y < box.top || y >= box.bottom;
}

// potvrzeni muze zavrit i puvodni formular. cestu zpet ulozime pred jeho odpojenim.
const focusPaths = new WeakMap<HTMLDialogElement, HTMLElement[]>();

function rememberFocus(dialog: HTMLDialogElement) {
  const active = document.activeElement;
  const parent = active?.closest("dialog");
  const path = parent ? (focusPaths.get(parent) ?? []) : [];
  focusPaths.set(
    dialog,
    active instanceof HTMLElement && active !== document.body ? [active, ...path] : path,
  );
}

function restoreFocus(dialog: HTMLDialogElement) {
  const path = focusPaths.get(dialog);
  if (!path) return;
  focusPaths.delete(dialog);
  // Pri obnove nadrazeneho dialogu muze byt jeho obsah jeste skryty.
  if (path[0]?.isConnected && path[0].closest("dialog") && !path[0].getClientRects().length) {
    requestAnimationFrame(() => {
      if (
        document.activeElement === document.body ||
        document.activeElement?.closest("dialog") === path[0]?.closest("dialog")
      )
        focusReturnTarget(path);
    });
    return;
  }
  focusReturnTarget(path);
}

function focusReturnTarget(path: HTMLElement[]) {
  const target = path.find(
    (element) =>
      element.isConnected && element.getClientRects().length && !element.matches(":disabled"),
  );
  (target ?? document.getElementById("main-content"))?.focus({ preventScroll: true });
}

// navigace v toku dokumentu nema nativni izolaci modalni vrstvy
function showPageDrawer(dialog: HTMLDialogElement) {
  const siblings = Array.from(dialog.parentElement?.children ?? []).filter(
    (node): node is HTMLElement => node instanceof HTMLElement && node !== dialog && !node.inert,
  );
  dialog.show();
  for (const sibling of siblings) sibling.inert = true;
  return () => {
    for (const sibling of siblings) sibling.inert = false;
  };
}

// pro potvrzeni a kratkou upravu. placement="end" vyhrad nahledu detailu vedle
// seznamu. delsi tvorbu a pruvodce otevri pres TaskPage. onClose musi hlidat neulozene
// zmeny. pro jednorazove udaje nebo nechraneny koncept nastav dismissOnBackdrop na false.
export function Dialog({
  open,
  onClose,
  title,
  headerActions,
  description,
  children,
  className,
  busy = false,
  presentation = "dialog",
  placement = "center",
  showCancel = false,
  dismissOnBackdrop = true,
  cancelLabel,
  initialFocus = showCancel ? "title" : "first-control",
  size = "standard",
  contentKey,
}: {
  open: boolean;
  onClose: () => void;
  title: string | ReactElement;
  headerActions?: ReactNode;
  description?: string;
  children: ReactNode;
  className?: string;
  busy?: boolean;
  presentation?: "dialog" | "drawer";
  placement?: "center" | "end";
  showCancel?: boolean;
  dismissOnBackdrop?: boolean;
  cancelLabel?: string;
  initialFocus?: "first-control" | "title";
  /** Stejný prostor pro načítání i výsledný obsah. */
  size?: "compact" | "standard" | "wide" | "workspace" | "viewer";
  contentKey?: string | number;
}) {
  const { t } = useTranslation();
  const portal = useContext(DialogPortalContext);
  const ref = useRef<HTMLDialogElement>(null);
  const releasePage = useRef<(() => void) | null>(null);
  const backdropPress = useRef(false);
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const previousContentKey = useRef(contentKey);
  const titleId = useId();
  const descriptionId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        backdropPress.current = false;
        rememberFocus(dialog);
        rememberDialogScroll();
        if (
          presentation === "drawer" &&
          getComputedStyle(dialog).getPropertyValue("--drawer-layout").trim() === "page"
        ) {
          releasePage.current = showPageDrawer(dialog);
        } else {
          dialog.showModal();
        }
        const target =
          initialFocus === "title" ? titleRef.current : (firstControl(dialog) ?? titleRef.current);
        target?.focus({ preventScroll: true });
        dialog.scrollTop = 0;
      }
    } else if (dialog.open) {
      releasePage.current?.();
      releasePage.current = null;
      dialog.close();
      restoreFocus(dialog);
    }
  }, [open, initialFocus, presentation]);
  useLayoutEffect(() => {
    if (open && ref.current?.open) return registerDialog(ref.current);
  }, [open]);
  const present = useOverlayPresence(ref, open);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (open && panel && presentation === "dialog" && placement !== "end" && size !== "viewer")
      return observeSurfaceHeight(panel);
  }, [open, presentation, placement, size]);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const dialog = ref.current;
    if (!open || !viewport || !dialog || presentation === "drawer") return;
    const resize = () => {
      const keyboard = viewport.scale === 1 && viewport.height < window.innerHeight - 1;
      dialog.toggleAttribute("data-constrained", keyboard);
      if (!keyboard) return;
      dialog.style.setProperty("--dialog-top", `${viewport.offsetTop}px`);
      dialog.style.setProperty("--dialog-height", `${viewport.height}px`);
    };
    resize();
    return observeViewport(resize);
  }, [open, presentation]);
  useEffect(() => {
    const dialog = ref.current;
    if (!open || initialFocus !== "first-control" || !footer || !dialog?.open) return;
    if (
      document.activeElement === dialog ||
      document.activeElement === titleRef.current ||
      !dialog.contains(document.activeElement)
    ) {
      firstControl(footer)?.focus({ preventScroll: true });
    }
  }, [footer, open, initialFocus]);
  useLayoutEffect(() => {
    if (previousContentKey.current === contentKey) return;
    previousContentKey.current = contentKey;
    if (!open || !ref.current?.open) return;
    // novy krok zacina nadpisem; fokus nesmi zustat na odstranene nebo zakazane akci
    titleRef.current?.focus({ preventScroll: true });
    ref.current.scrollTop = 0;
    const body = ref.current.querySelector<HTMLElement>(":scope > .dialog-content");
    if (body) body.scrollTop = 0;
    if (footer) footer.scrollTop = 0;
  }, [contentKey, open, footer]);
  useEffect(() => {
    const dialog = ref.current;
    return () => {
      releasePage.current?.();
      releasePage.current = null;
      if (dialog?.open) dialog.close();
      if (dialog) restoreFocus(dialog);
    };
  }, []);
  const surface = (
    <dialog
      ref={ref}
      data-presentation={presentation}
      data-placement={placement}
      data-exiting={(!open && present) || undefined}
      data-size={size}
      inert={!open}
      aria-modal={presentation === "drawer" && open ? true : undefined}
      aria-busy={busy || undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onPointerDownCapture={(event) => {
        const dialog = event.currentTarget;
        // prvni kliknuti mimo vnorenou nabidku smi zavrit jen tuto nabidku
        backdropPress.current =
          dismissOnBackdrop &&
          !busy &&
          event.isPrimary &&
          event.button === 0 &&
          !dialog.querySelector(`${dismissiblePopover}, .ui-select-popup`) &&
          onBackdrop(dialog, event.target, event.clientX, event.clientY);
      }}
      onPointerCancel={() => {
        backdropPress.current = false;
      }}
      onClick={(event) => {
        const startedOutside = backdropPress.current;
        backdropPress.current = false;
        if (
          startedOutside &&
          !event.defaultPrevented &&
          dismissOnBackdrop &&
          !busy &&
          open &&
          onBackdrop(event.currentTarget, event.target, event.clientX, event.clientY)
        ) {
          event.stopPropagation();
          onClose();
        }
      }}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
        // vnorenemu vyberu nechame prvni Escape vcetne obsluhy na dokumentu
        if (
          event.key === "Escape" &&
          event.currentTarget.querySelector(".ui-select-popup:not([data-ending-style])")
        )
          return;
        if (event.key === "Tab" || event.key === "Escape") event.stopPropagation();
        if (event.key === "Tab") {
          // pri zmene obsahu nebo zvetseni textu se muze objevit posuvnik
          const content = event.currentTarget.querySelector<HTMLElement>(
            ":scope > .dialog-content",
          );
          if (content) {
            const scrollArea = event.currentTarget.hasAttribute("data-scroll-all")
              ? event.currentTarget
              : content;
            content.tabIndex = scrollArea.scrollHeight > scrollArea.clientHeight ? 0 : -1;
          }
          const controls = tabStops(event.currentTarget);
          const first = controls[0];
          const last = controls.at(-1);
          if (!first) {
            event.preventDefault();
            return;
          }
          if (
            event.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === event.currentTarget ||
              document.activeElement === titleRef.current)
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
          const popover = event.currentTarget.querySelector<HTMLElement>(dismissiblePopover);
          if (popover) {
            popover.hidePopover();
            return;
          }
          if (!busy) onClose();
        }
      }}
      onCancel={(event) => {
        // Po odebrání aktivního pole dorazí Escape jako nativní cancel.
        // React ho přes portál předá i pozastavenému rodiči.
        event.stopPropagation();
        event.preventDefault();
        if (!busy) onClose();
      }}
      className={cn("app-dialog", size === "viewer" && "ui-viewer", className)}
    >
      {present && (
        <>
          {presentation === "drawer" ? (
            <h2 id={titleId} ref={titleRef} tabIndex={-1} className="sr-only">
              {title}
            </h2>
          ) : (
            <div className="dialog-header">
              <div className="dialog-heading" data-viewer-space={size === "viewer" || undefined}>
                <h2 id={titleId} ref={titleRef} tabIndex={-1} className="dialog-title">
                  {title}
                </h2>
                {headerActions}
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
            <section
              ref={observeOverlayContent}
              className="dialog-content"
              aria-labelledby={titleId}
              tabIndex={-1}
            >
              {description && (
                <p id={descriptionId} className="dialog-description">
                  {description}
                </p>
              )}
              <DialogActionsContext.Provider value={footer}>
                <DialogPortalContext.Provider value>
                  <PanelContent>{children}</PanelContent>
                </DialogPortalContext.Provider>
              </DialogActionsContext.Provider>
            </section>
          )}
          {presentation === "dialog" && <div ref={setFooter} className="dialog-footer" />}
        </>
      )}
    </dialog>
  );
  return portal ? createPortal(surface, document.fullscreenElement ?? document.body) : surface;
}
