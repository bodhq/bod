import type * as React from "react";

import { AlertCircle, RefreshCw } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";
import { Button } from "../actions/Button";
import { usePanelContext } from "../layout/Panel";
import { focusDialogError } from "../overlays/focus";

export interface ErrorStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title?: React.ReactNode;
  error?: unknown;
  message?: React.ReactNode;
  action?: React.ReactNode;
  onRetry?: () => unknown;
}

// pro opakovani neuspesneho pozadavku, pro prvni odeslani pouzij Button.
export function RetryButton({
  onRetry,
  secondary = false,
  pending = false,
}: {
  onRetry: () => unknown;
  secondary?: boolean;
  pending?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant={secondary ? "secondary" : "primary"}
      isLoading={pending}
      onClick={() => onRetry()}
    >
      <RefreshCw aria-hidden="true" />
      {t("common.retry")}
    </Button>
  );
}

export function errorDetail(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError || error instanceof SyntaxError)
    ? error.message
    : undefined;
}

// pro chybu cele oblasti s moznosti opakovani, chybu vstupu dej do Field.
export function ErrorState({
  title,
  error,
  message,
  action,
  onRetry,
  className,
  ...props
}: ErrorStateProps) {
  const { t } = useTranslation();
  const insidePanel = usePanelContext();
  const Heading = insidePanel ? "h3" : "h2";
  const description = message ?? errorDetail(error);
  const detail = description || (!title && t(onRetry ? "common.errorDescription" : "common.error"));
  const recovery = action ?? (onRetry && <RetryButton secondary onRetry={onRetry} />);
  return (
    <div className={cn("ui-error", className)} {...props}>
      <div className="ui-error-copy" ref={focusDialogError} role="alert">
        <AlertCircle aria-hidden="true" className="ui-feedback-icon" />
        <div>
          {title && <Heading>{title}</Heading>}
          {detail && detail !== title && <div>{detail}</div>}
        </div>
      </div>
      {recovery && <div className="page-actions">{recovery}</div>}
    </div>
  );
}
