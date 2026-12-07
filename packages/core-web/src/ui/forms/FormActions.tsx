import type { ReactNode } from "react";
import type { ButtonProps } from "../actions/Button";

import { ArrowLeft } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../actions/Button";
import { DialogActions } from "../overlays/DialogActions";

// spolecne akce formulare; validace a navigace zustavaji volajicimu
export function FormActions({
  submitLabel,
  submitTone,
  onSubmit,
  onCancel,
  onBack,
  backLabel,
  cancelLabel,
  dirty = false,
  pending = false,
  disabled = false,
  backDisabled = false,
  className,
  status,
  form,
}: {
  submitLabel?: ButtonProps["children"];
  submitTone?: ButtonProps["tone"];
  onSubmit?: () => void;
  onCancel?: () => void;
  onBack?: () => void;
  backLabel?: string;
  cancelLabel?: string;
  dirty?: boolean;
  pending?: boolean;
  disabled?: boolean;
  backDisabled?: boolean;
  className?: string;
  status?: ReactNode;
  form?: string;
}) {
  const { t } = useTranslation();
  return (
    <DialogActions>
      <div className={`form-actions${className ? ` ${className}` : ""}`}>
        {status && <div className="form-action-status">{status}</div>}
        {onCancel && (
          <Button
            variant="secondary"
            tone={dirty ? "danger" : undefined}
            disabled={pending}
            onClick={onCancel}
          >
            {cancelLabel ?? t(dirty ? "records.discardAction" : "common.cancel")}
          </Button>
        )}
        {onBack && (
          <Button variant="secondary" disabled={pending || backDisabled} onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" /> {backLabel ?? t("common.back")}
          </Button>
        )}
        <Button
          type={onSubmit ? "button" : "submit"}
          form={form}
          onClick={onSubmit}
          disabled={disabled}
          isLoading={pending}
          tone={submitTone}
        >
          {submitLabel ?? t("common.save")}
        </Button>
      </div>
    </DialogActions>
  );
}
