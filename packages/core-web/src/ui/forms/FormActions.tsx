import type { ReactNode } from "react";
import type { ButtonProps } from "../actions/Button";

import { ArrowLeft } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../actions/Button";
import { CancelButton } from "../actions/CancelButton";
import { NavigationButton } from "../navigation/NavigationButton";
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
  busy = false,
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
  busy?: boolean;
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
          <CancelButton dirty={dirty} disabled={pending || busy} onClick={onCancel}>
            {cancelLabel}
          </CancelButton>
        )}
        {onBack && (
          <NavigationButton
            size="default"
            disabled={pending || busy || backDisabled}
            onClick={onBack}
          >
            <ArrowLeft size={16} aria-hidden="true" /> {backLabel ?? t("common.back")}
          </NavigationButton>
        )}
        <Button
          type={onSubmit ? "button" : "submit"}
          form={form}
          onClick={onSubmit}
          disabled={busy || disabled}
          isLoading={pending}
          tone={submitTone}
        >
          {submitLabel ?? t("common.save")}
        </Button>
      </div>
    </DialogActions>
  );
}
