import type { ButtonProps } from "../../ui/actions/Button";

import { type ReactNode, useId, useRef, useState } from "react";

import { useDiscardChanges } from "../../hooks/useDiscardChanges";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { FormActions } from "../../ui/forms/FormActions";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { Dialog } from "../../ui/overlays/Dialog";

export function CommandForm({
  title,
  values,
  onClose,
  onSubmit,
  onSaved,
  children,
  submitLabel,
  submitTone,
  disabled = false,
  presentation = "page",
}: {
  title: string;
  values: unknown;
  onClose: () => void;
  onSubmit: () => Promise<unknown>;
  onSaved?: (result: unknown) => void;
  children: ReactNode;
  submitLabel?: string;
  submitTone?: ButtonProps["tone"];
  disabled?: boolean;
  presentation?: "dialog" | "page";
}) {
  const initial = useRef(JSON.stringify(values));
  const formId = useId();
  const dirty = initial.current !== JSON.stringify(values);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const close = useDiscardChanges(dirty, pending, onClose);
  useUnsavedChanges(dirty);
  const content = (
    <form
      id={formId}
      className="ui-stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending || disabled) return;
        setPending(true);
        setError(null);
        try {
          const result = await onSubmit();
          if (onSaved) onSaved(result);
          else onClose();
        } catch (reason) {
          setError(reason);
        } finally {
          setPending(false);
        }
      }}
    >
      <fieldset disabled={pending} className="ui-stack">
        {children}
      </fieldset>
      {error != null && <ErrorState error={error} />}
      <FormActions
        form={formId}
        onCancel={close}
        dirty={dirty}
        pending={pending}
        disabled={disabled}
        submitLabel={submitLabel}
        submitTone={submitTone}
      />
    </form>
  );
  return presentation === "dialog" ? (
    <Dialog open title={title} onClose={close} busy={pending}>
      {content}
    </Dialog>
  ) : (
    <Panel>
      <PanelHeader title={title} />
      {content}
    </Panel>
  );
}
