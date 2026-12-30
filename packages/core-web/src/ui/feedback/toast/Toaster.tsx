import { Toast as BaseToast } from "@base-ui/react/toast";
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import { useTranslation } from "../../../i18n/runtime";
import { NavigationButton } from "../../navigation/NavigationButton";
import { useOverlayContainer } from "../../overlays/useOverlayContainer";
import { type ToastData, toastManager } from "./toast";
import "./toast.css";

const icons = {
  default: Info,
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
  warning: TriangleAlert,
};

function ToastList({ layered }: { layered: boolean }) {
  const { t } = useTranslation();
  const { toasts } = BaseToast.useToastManager<ToastData>();
  const viewport = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  // transformace dialogu by jinak po dobu animace ukotvila oznameni k jeho okraji
  const visible = toasts.length > 0;
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!layered || !visible || !node?.isConnected || !node.showPopover) return;
    if (!node.matches(":popover-open")) node.showPopover();
    return () => {
      if (node.isConnected && node.matches(":popover-open")) node.hidePopover();
    };
  }, [layered, visible]);

  // pri primem vstupu na krizek bez F6 nema knihovna ulozeny puvodni fokus
  const hasOpenToast = toasts.some((toast) => toast.transitionStatus !== "ending");
  useLayoutEffect(() => {
    if (hasOpenToast) return;
    const target = origin.current;
    origin.current = null;
    if (target?.isConnected && viewport.current?.contains(document.activeElement))
      target.focus({ preventScroll: true });
  }, [hasOpenToast]);
  return (
    <BaseToast.Viewport
      ref={viewport}
      popover={layered ? "manual" : undefined}
      onFocusCapture={({ currentTarget, relatedTarget }) => {
        if (!currentTarget.contains(relatedTarget))
          origin.current = relatedTarget instanceof HTMLElement ? relatedTarget : null;
      }}
      className="ui-toaster"
      aria-label={t("common.notifications")}
      onKeyDown={(event) => {
        // Escape po zavreni oznameni nesmi zavrit i nativni dialog
        if (event.key === "Escape" && event.target !== event.currentTarget) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      {toasts.map((toast) => {
        const variant = toast.data?.variant ?? "default";
        const Icon = icons[variant];
        return (
          <BaseToast.Root
            key={toast.id}
            toast={toast}
            aria-description={variant === "default" ? undefined : t(`feedback.tone.${variant}`)}
            className="ui-toast"
            swipeDirection="right"
          >
            <BaseToast.Content className="toast-content">
              <Icon className="ui-feedback-icon" aria-hidden="true" />
              <BaseToast.Title className="toast-message" />
              <BaseToast.Close
                aria-hidden={false}
                render={
                  <NavigationButton aria-label={t("common.dismiss")} title={t("common.close")} />
                }
              >
                <X size={18} aria-hidden="true" />
              </BaseToast.Close>
            </BaseToast.Content>
          </BaseToast.Root>
        );
      })}
    </BaseToast.Viewport>
  );
}

// pro kratka oznameni v koreni aplikace, trvale chyby ponech u obsahu.
export function Toaster() {
  const container = useOverlayContainer();
  return (
    <BaseToast.Provider toastManager={toastManager} limit={3}>
      <BaseToast.Portal container={container} className="toast-portal">
        <ToastList layered={!!container} />
      </BaseToast.Portal>
    </BaseToast.Provider>
  );
}
