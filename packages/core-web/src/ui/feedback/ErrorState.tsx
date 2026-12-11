import type * as React from "react";

import { AlertCircle, RefreshCw } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";
import { Button } from "../actions/Button";
import { PanelBoundary, PanelHeader, usePanelContext } from "../layout/Panel";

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
  const insidePanel = usePanelContext();
  const description =
    message ??
    (error
      ? error instanceof Error
        ? error.message
        : t("common.unknownError")
      : onRetry
        ? t("common.errorDescription")
        : undefined);
  const recovery =
    action ??
    (onRetry && (
      <Button variant={insidePanel ? "secondary" : "primary"} onClick={onRetry}>
        <RefreshCw size={18} aria-hidden="true" />
        {t("common.retry")}
      </Button>
    ));
  return (
    <PanelBoundary>
      <div role="alert" className={cn("ui-error", className)} {...props}>
        <div className="ui-error-copy">
          <PanelHeader
            title={title ?? t("common.error")}
            description={description}
            icon={<AlertCircle size={20} className="ui-error-icon" />}
            level={insidePanel ? "h3" : "h2"}
          />
        </div>
        {recovery && <div className="page-actions">{recovery}</div>}
      </div>
    </PanelBoundary>
  );
}
