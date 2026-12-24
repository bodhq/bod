import type { ReactNode } from "react";
import type { ButtonProps } from "../actions/Button";

import { ArrowLeft } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../actions/Button";
import { CancelButton } from "../actions/CancelButton";
import { observeBarHeight } from "../layout/viewport";
import { NavigationButton } from "../navigation/NavigationButton";
import { DialogActions } from "../overlays/DialogActions";

function measureActions(bar: HTMLDivElement | null) {
  if (bar?.parentElement) return observeBarHeight(bar.parentElement, bar, "--save-bar-height");
}

// pro trvale dostupne ulozeni rozpracovanych zmen, v dialogu pouzij FormActions.
export function SaveBar({
  children,
  className = "",
  sticky = true,
}: {
  children: ReactNode;
  className?: string;
  sticky?: boolean;
}) {
  return (
    <div
      ref={sticky ? measureActions : undefined}
      className={`ui-save-bar ${className}`}
      data-sticky={sticky}
    >
      {children}
    </div>
  );
}

// spolecne akce formulare; validace a navigace zustavaji volajicimu
// pro odeslani a zruseni formulare, stav ukladani predej pres status. na uzke plose nech akce
// zalomit.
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
  sticky = false,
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
  sticky?: boolean;
  className?: string;
  status?: ReactNode;
  form?: string;
}) {
  const { t } = useTranslation();
  const Container = sticky ? SaveBar : "div";
  return (
    <DialogActions>
      <Container className={`form-actions${className ? ` ${className}` : ""}`}>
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
          data-submit-action=""
          type={onSubmit ? "button" : "submit"}
          form={form}
          onClick={onSubmit}
          disabled={busy || disabled}
          isLoading={pending}
          tone={submitTone}
        >
          {submitLabel ?? t("common.save")}
        </Button>
      </Container>
    </DialogActions>
  );
}
