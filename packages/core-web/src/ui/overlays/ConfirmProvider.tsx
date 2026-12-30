import type { ButtonProps } from "../actions/Button";

import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { ErrorState } from "../feedback/ErrorState";
import { type ActionFeedback, useActionFeedback } from "../feedback/useActionFeedback";
import { FormActions } from "../forms/FormActions";
import { Dialog } from "./Dialog";

interface Confirmation {
  title: string;
  description: string;
  details?: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  tone?: ButtonProps["tone"];
  feedback?: ActionFeedback;
  onConfirm: () => unknown;
  onCancel?: () => void;
}

const ConfirmContext = createContext<((options: Confirmation) => void) | null>(null);

// pro sdilene potvrzovani v koreni aplikace, nevytvarej instanci pro kazdou akci.
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const notify = useActionFeedback();
  const [request, setRequest] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = useRef(false);
  const confirm = useCallback((options: Confirmation) => {
    if (active.current) {
      options.onCancel?.();
      return;
    }
    active.current = true;
    setError(null);
    setRequest(options);
  }, []);
  const close = () => {
    if (busy) return;
    request?.onCancel?.();
    active.current = false;
    setRequest(null);
    setError(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog
        open={!!request}
        dismissOnBackdrop
        onClose={close}
        title={request?.title ?? t("common.confirmation")}
        description={request?.description}
        busy={busy}
        size="compact"
      >
        {request?.details}
        {error && <ErrorState className="mt-4" message={error} />}
        <FormActions
          onCancel={close}
          pending={busy}
          submitLabel={request?.confirmLabel ?? t("common.confirmation")}
          submitTone={request?.destructive ? "danger" : request?.tone}
          onSubmit={async () => {
            if (!request || busy) return;
            setBusy(true);
            try {
              await request.onConfirm();
              notify(request.feedback ?? false);
              active.current = false;
              setRequest(null);
            } catch (cause) {
              setError(cause instanceof Error ? cause.message : t("common.actionError"));
            } finally {
              setBusy(false);
            }
          }}
        />
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm vyžaduje ConfirmProvider.");
  return confirm;
}
