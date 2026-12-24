import { Toast as BaseToast } from "@base-ui/react/toast";
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";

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

function ToastList() {
  const { t } = useTranslation();
  const { toasts } = BaseToast.useToastManager<ToastData>();
  return toasts.map((toast) => {
    const variant = toast.data?.variant ?? "default";
    const Icon = icons[variant];
    return (
      <BaseToast.Root key={toast.id} toast={toast} className="ui-toast" swipeDirection="right">
        <BaseToast.Content className="toast-content">
          <Icon size={18} className="toast-icon" aria-hidden="true" />
          <BaseToast.Title className="toast-message" />
          <BaseToast.Close
            aria-hidden={false}
            render={<NavigationButton size="default" aria-label={t("common.dismiss")} />}
          >
            {t("common.close")}
          </BaseToast.Close>
        </BaseToast.Content>
      </BaseToast.Root>
    );
  });
}

// pro kratka oznameni v koreni aplikace, trvale chyby ponech u obsahu.
export function Toaster() {
  const container = useOverlayContainer();
  const { t } = useTranslation();
  return (
    <BaseToast.Provider toastManager={toastManager} limit={3}>
      <BaseToast.Portal container={container} className="toast-portal">
        <BaseToast.Viewport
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
          <ToastList />
        </BaseToast.Viewport>
      </BaseToast.Portal>
    </BaseToast.Provider>
  );
}
