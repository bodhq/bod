import type { ReactNode } from "react";
import type { ButtonProps } from "../actions/Button";

import { ArrowLeft } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../actions/Button";

/** Shared form and wizard footer. Validation and navigation stay with the caller. */
export function FormActions({
  submitLabel,
  onSubmit,
  onCancel,
  onBack,
  backLabel,
  cancelLabel,
  pending = false,
  disabled = false,
  backDisabled = false,
  className,
  status,
}: {
  submitLabel?: ButtonProps["children"];
  onSubmit?: () => void;
  onCancel?: () => void;
  onBack?: () => void;
  backLabel?: string;
  cancelLabel?: string;
  pending?: boolean;
  disabled?: boolean;
  backDisabled?: boolean;
  className?: string;
  status?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className={`form-actions${className ? ` ${className}` : ""}`}>
      {status && <div className="form-action-status">{status}</div>}
      {onCancel && (
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          {cancelLabel ?? t("common.cancel")}
        </Button>
      )}
      {onBack && (
        <Button variant="outline" disabled={pending || backDisabled} onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> {backLabel ?? t("common.back")}
        </Button>
      )}
      <Button
        type={onSubmit ? "button" : "submit"}
        onClick={onSubmit}
        disabled={disabled}
        isLoading={pending}
      >
        {submitLabel ?? t("common.save")}
      </Button>
    </div>
  );
}
