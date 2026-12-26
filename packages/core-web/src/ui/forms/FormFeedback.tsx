import { Check } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { errorDetail } from "../feedback/ErrorState";
import { focusDialogError } from "../overlays/focus";

type FormFeedbackProps = {
  id?: string;
  hint?: string;
  error?: unknown;
  fallback?: string;
  status?: string;
  saved?: boolean;
};

// pro vysledek celeho formulare, chybu konkretni hodnoty uved u pole.
export function FormFeedback({ id, hint, error, fallback, status, saved }: FormFeedbackProps) {
  const { t } = useTranslation();
  const message = typeof error === "string" ? error : errorDetail(error);
  const failure = error ? message || fallback || t("common.error") : undefined;
  return (
    <div id={id} className="ui-form-feedback" data-saved={saved || undefined}>
      {hint && <span aria-hidden={!!(failure || status)}>{hint}</span>}
      <span role="status" aria-atomic="true">
        {saved && status && !failure && <Check aria-hidden="true" />}
        {failure ? null : status}
      </span>
      {failure && (
        <span ref={focusDialogError} role="alert">
          {failure}
        </span>
      )}
    </div>
  );
}
