import { Toast as BaseToast, type ToastObject } from "@base-ui/react/toast";

export type ToastVariant = "default" | "success" | "error" | "info" | "warning";

export interface ToastData {
  variant: ToastVariant;
}

export type Toast = ToastObject<ToastData>;

export const toastManager = BaseToast.createToastManager<ToastData>();

interface ToastOptions {
  duration?: number;
}

function show(message: string, variant: ToastVariant, options?: ToastOptions) {
  return toastManager.add({
    title: message,
    type: variant,
    data: { variant },
    timeout: options?.duration ?? (variant === "error" ? 0 : 10000),
    priority: variant === "error" ? "high" : "low",
  });
}

export const toast = {
  default: (message: string, options?: ToastOptions) => show(message, "default", options),
  success: (message: string, options?: ToastOptions) => show(message, "success", options),
  error: (message: string, options?: ToastOptions) => show(message, "error", options),
  info: (message: string, options?: ToastOptions) => show(message, "info", options),
  warning: (message: string, options?: ToastOptions) => show(message, "warning", options),
  dismiss: (id: string) => toastManager.close(id),
};
