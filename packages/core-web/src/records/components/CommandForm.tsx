import type { ButtonProps } from "../../ui/actions/Button";

import {
  type ReactNode,
  type Ref,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { isUncertainCommandError } from "../../api/api-errors";
import { useDiscardChanges } from "../../hooks/useDiscardChanges";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useTranslation } from "../../i18n/runtime";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { type ActionFeedback, useActionFeedback } from "../../ui/feedback/useActionFeedback";
import { FormActions } from "../../ui/forms/FormActions";
import { StepProgress } from "../../ui/navigation/StepProgress";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { Dialog } from "../../ui/overlays/Dialog";
import { useFormState } from "./FormNavigation";

// pro upravu s validaci a ochranou rozepsanych dat, nevnoruj do dalsiho formulare.
// inline pouzij uvnitr pojmenovaneho oddilu s vlastnim nadpisem.
export function CommandForm({
  title,
  values,
  errorKey,
  onClose,
  closeRef,
  onSubmit,
  onSaved,
  children,
  submitLabel,
  feedback = "saved",
  submitTone,
  disabled = false,
  presentation = "dialog",
  initialFocus,
  size,
  recoverable = false,
  hasPendingChanges = false,
  busy = false,
  steps,
}: {
  title: string;
  values: unknown;
  errorKey?: string;
  onClose: () => void;
  // Vložený formulář musí chránit rozpracovaná data i při zavření nadřazeného dialogu.
  closeRef?: Ref<() => void>;
  onSubmit: () => Promise<unknown>;
  onSaved?: (result: unknown) => void;
  children?: ReactNode;
  steps?: readonly { title: string; complete: boolean; content: ReactNode; onEnter?: () => void }[];
  submitLabel?: string;
  feedback?: ActionFeedback;
  submitTone?: ButtonProps["tone"];
  disabled?: boolean;
  presentation?: "dialog" | "inline";
  initialFocus?: "title" | "first-control";
  size?: "standard" | "wide" | "workspace";
  recoverable?: boolean;
  hasPendingChanges?: boolean;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  const notify = useActionFeedback();
  const confirm = useConfirm();
  const attempt = useRef<(() => Promise<unknown>) | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [committed, setCommitted] = useState(false);
  const initial = useRef(JSON.stringify(values));
  const formId = useId();
  const [step, setStep] = useState(0);
  const activeStep = steps?.[step];
  const lastStep = !steps?.length || step === steps.length - 1;
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  useLayoutEffect(() => {
    // V dialogu řídí fokus a návrat na začátek contentKey. Druhý fokus
    // na skrytý nadpis by na telefonu posunul obsah za seznam kroků.
    if (presentation === "inline" && previousStep.current !== step)
      stepHeading.current?.focus({ preventScroll: true });
    previousStep.current = step;
  }, [step, presentation]);
  const dirty =
    !committed && (uncertain || hasPendingChanges || initial.current !== JSON.stringify(values));
  const [pending, setPending] = useState(false);
  const blocked = pending || busy;
  const [submittedKey, setSubmittedKey] = useState(errorKey);
  const [error, setError] = useState<unknown>(null);
  const invalid = lastStep
    ? disabled || steps?.some((item) => !item.complete)
    : !activeStep?.complete;
  const closeDraft = useDiscardChanges(dirty, blocked, onClose);
  const close = () => {
    if (blocked) return;
    if (!uncertain) return closeDraft();
    confirm({
      title: t("command.closeTitle"),
      description: t("command.closeHint"),
      confirmLabel: t("common.close"),
      onConfirm: onClose,
    });
  };
  useImperativeHandle(closeRef, () => close);
  useUnsavedChanges(dirty);
  useFormState(formId, dirty, blocked);
  const unavailable = (index: number) =>
    blocked ||
    uncertain ||
    committed ||
    !!(steps?.[index]?.onEnter && steps.slice(0, index).some((item) => !item.complete));
  const goToStep = (index: number) => {
    if (step === index || unavailable(index)) return;
    setError(null);
    setStep(index);
    steps?.[index]?.onEnter?.();
  };
  const content = (
    <form
      id={formId}
      aria-label={presentation === "inline" ? title : undefined}
      className="ui-stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (blocked || committed || (invalid && !uncertain)) return;
        if (!lastStep && !uncertain) {
          goToStep(step + 1);
          return;
        }
        setSubmittedKey(errorKey);
        setPending(true);
        setError(null);
        let result: unknown;
        try {
          const send = recoverable && attempt.current ? attempt.current : onSubmit;
          attempt.current = send;
          result = await send();
        } catch (reason) {
          if (recoverable && isUncertainCommandError(reason)) setUncertain(true);
          else {
            setUncertain(false);
            attempt.current = null;
          }
          setError(reason);
          setPending(false);
          return;
        }
        attempt.current = null;
        setUncertain(false);
        if (recoverable) setCommitted(true);
        try {
          if (onSaved) onSaved(result);
          else onClose();
          notify(feedback);
        } catch (reason) {
          setError(reason);
        } finally {
          setPending(false);
        }
      }}
    >
      {!!steps?.length && (
        <StepProgress
          steps={steps.map((item) => item.title)}
          current={step}
          completed={steps.map((item, index) => item.complete && (index < step || committed))}
          onChange={goToStep}
          disabled={unavailable}
          compactOnNarrow
        />
      )}
      <fieldset disabled={blocked || uncertain || committed} className="ui-stack">
        {activeStep && (
          <section className="ui-stack" key={step}>
            <h3 className="sr-only" ref={stepHeading} tabIndex={-1}>
              {activeStep.title}
            </h3>
            {activeStep.content}
          </section>
        )}
        {children}
      </fieldset>
      {uncertain && <p role="alert">{t("command.uncertain")}</p>}
      {uncertain && error != null && typeof error === "object" && "commandStatus" in error && (
        <p role="status">
          {t(error.commandStatus === "committed" ? "command.committedHint" : "command.unknownHint")}
        </p>
      )}
      {error != null && (uncertain || committed || submittedKey === errorKey) && (
        <ErrorState error={error} />
      )}
      <FormActions
        form={formId}
        onCancel={close}
        cancelLabel={uncertain || committed ? t("common.close") : undefined}
        dirty={dirty && !uncertain}
        onBack={
          steps?.length && step > 0 && !uncertain && !committed
            ? () => goToStep(step - 1)
            : undefined
        }
        pending={pending}
        busy={busy}
        disabled={committed || (invalid && !uncertain)}
        submitLabel={
          uncertain
            ? t("command.verify")
            : committed
              ? t("command.saved")
              : !lastStep
                ? t("steps.next")
                : submitLabel
        }
        submitTone={lastStep ? submitTone : undefined}
      />
    </form>
  );
  if (presentation === "inline") return content;
  return (
    <Dialog
      open
      size={size ?? (steps?.length ? "wide" : "standard")}
      initialFocus={initialFocus}
      contentKey={step}
      showCancel={!!steps?.length}
      title={title}
      onClose={close}
      busy={blocked}
      dismissOnBackdrop
    >
      {content}
    </Dialog>
  );
}
