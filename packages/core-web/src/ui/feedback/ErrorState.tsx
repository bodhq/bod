import type * as React from "react";

import { AlertCircle } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";
import { Button } from "../actions/Button";
import { PanelBoundary } from "../layout/Panel";

export interface ErrorStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title?: React.ReactNode;
  error?: Error | unknown;
  message?: React.ReactNode;
  action?: React.ReactNode;
  onRetry?: () => unknown;
}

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
  const recovery =
    action ??
    (onRetry && (
      <Button variant="secondary" onClick={onRetry}>
        {t("common.retry")}
      </Button>
    ));
  return (
    <PanelBoundary>
      <div role="alert" className={cn("ui-error", className)} {...props}>
        <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
        <div>
          <strong>{title ?? t("common.error")}</strong>
          {Boolean(message || error) && (
            <p>{message || (error instanceof Error ? error.message : t("common.unknownError"))}</p>
          )}
          {recovery && <div className="mt-2">{recovery}</div>}
        </div>
      </div>
    </PanelBoundary>
  );
}
