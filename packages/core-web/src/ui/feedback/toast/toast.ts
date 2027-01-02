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

const timeouts: Record<ToastVariant, number> = {
  default: 6000,
  success: 5000,
  info: 7000,
  warning: 10000,
  error: 0,
};

// Pri rychlem opakovani stejne akce obnov casovac posledniho oznameni.
let last: { message: string; variant: ToastVariant; id: string; at: number } | undefined;

export function resetFeedback() {
  last = undefined;
  toastManager.close();
}

function show(message: string, variant: ToastVariant, options?: ToastOptions) {
  const at = performance.now();
  const previous =
    last?.message === message && last.variant === variant && at - last.at < 1000
      ? last.id
      : undefined;
  const id: string = toastManager.add({
    id: previous,
    title: message,
    type: variant,
    data: { variant },
    timeout: options?.duration ?? timeouts[variant],
    priority: variant === "error" ? "high" : "low",
    onClose: () => {
      if (last?.id === id) last = undefined;
    },
  });
  last = { message, variant, id, at };
  return id;
}

export const toast = {
  default: (message: string, options?: ToastOptions) => show(message, "default", options),
  success: (message: string, options?: ToastOptions) => show(message, "success", options),
  error: (message: string, options?: ToastOptions) => show(message, "error", options),
  info: (message: string, options?: ToastOptions) => show(message, "info", options),
  warning: (message: string, options?: ToastOptions) => show(message, "warning", options),
  dismiss: (id: string) => toastManager.close(id),
};
