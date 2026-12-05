"use client";

import type * as React from "react";

import { AlertCircle } from "lucide-react";

import { Button } from "@/core/ui/actions/Button";
import { cn } from "@/core/utils";

export interface ErrorStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title?: React.ReactNode;
  error?: Error | unknown;
  message?: React.ReactNode;
  action?: React.ReactNode;
  onRetry?: () => unknown;
}

export function ErrorState({
  title = "Nastala chyba",
  error,
  message,
  action,
  onRetry,
  className,
  ...props
}: ErrorStateProps) {
  const recovery =
    action ??
    (onRetry && (
      <Button variant="outline" onClick={onRetry}>
        Zkusit znovu
      </Button>
    ));
  return (
    <div role="alert" className={cn("ui-error", className)} {...props}>
      <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        {Boolean(message || error) && (
          <p>{message || (error instanceof Error ? error.message : "Neznámá chyba")}</p>
        )}
        {recovery && <div className="mt-2">{recovery}</div>}
      </div>
    </div>
  );
}
