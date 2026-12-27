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
import { registerDialog } from "./useOverlayContainer";
import { useOverlayPresence } from "./useOverlayPresence";

const InsideDialog = createContext(false);
// oznameni sdili horni vrstvu, ale neprebira zavirani nabidky
const dismissiblePopover = ":popover-open:not(.ui-toaster)";

function outside(dialog: HTMLDialogElement, x: number, y: number) {
  const box = dialog.getBoundingClientRect();
  return x < box.left || x >= box.right || y < box.top || y >= box.bottom;
}

// nativni navrat fokusu po odpojeni dialogu nemusi zachovat puvodni ovladac
function restoreFocus(previous: Element | null) {
  if (document.activeElement?.closest(".ui-task-outlet") && !previous?.closest(".ui-task-outlet"))
    return;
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
  size?: "compact" | "standard" | "wide" | "workspace";
  contentKey?: string | number;
}) {
  const { t } = useTranslation();
  const nested = useContext(InsideDialog);
  const ref = useRef<HTMLDialogElement>(null);
  const releasePage = useRef<(() => void) | null>(null);
  const backdropPress = useRef(false);
  const previousFocus = useRef<Element | null>(null);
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
        previousFocus.current = document.activeElement;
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
      restoreFocus(previousFocus.current);
      previousFocus.current = null;
    }
  }, [open, initialFocus, presentation]);
  useLayoutEffect(() => {
    if (open && ref.current?.open) return registerDialog(ref.current);
  }, [open]);
  const present = useOverlayPresence(ref, open);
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
    ref.current.querySelector<HTMLElement>(":scope > .dialog-content")?.scrollTo({ top: 0 });
    footer?.scrollTo({ top: 0 });
  }, [contentKey, open, footer]);
  useEffect(() => {
    const dialog = ref.current;
    return () => {
      releasePage.current?.();
      releasePage.current = null;
      if (dialog?.open) dialog.close();
      if (previousFocus.current) {
        restoreFocus(previousFocus.current);
        previousFocus.current = null;
      }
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
          event.target === dialog &&
          !dialog.querySelector(`${dismissiblePopover}, .ui-select-popup`) &&
          outside(dialog, event.clientX, event.clientY);
      }}
      onPointerCancel={() => {
        backdropPress.current = false;
      }}
      onClick={(event) => {
        const startedOutside = backdropPress.current;
        backdropPress.current = false;
        if (
          startedOutside &&
          event.target === event.currentTarget &&
          !event.defaultPrevented &&
          dismissOnBackdrop &&
          !busy &&
          open &&
          outside(event.currentTarget, event.clientX, event.clientY)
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
        event.preventDefault();
        if (!busy) onClose();
      }}
      className={cn("app-dialog", className)}
    >
      {present && (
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
                <InsideDialog.Provider value>
                  <PanelContent>{children}</PanelContent>
                </InsideDialog.Provider>
              </DialogActionsContext.Provider>
            </section>
          )}
          {presentation === "dialog" && <div ref={setFooter} className="dialog-footer" />}
        </>
      )}
    </dialog>
  );
  return nested ? createPortal(surface, document.fullscreenElement ?? document.body) : surface;
}
