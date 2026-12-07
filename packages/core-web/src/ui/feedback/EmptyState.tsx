import type * as React from "react";

import { cn } from "../../utils";
import { PanelBoundary } from "../layout/Panel";

export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  children,
  ...props
}: EmptyStateProps) {
  return (
    <PanelBoundary>
      <div className={cn("ui-empty", className)} {...props}>
        {icon && (
          <div className="empty-icon" aria-hidden="true">
            {icon}
          </div>
        )}
        <p className="empty-title">{title}</p>
        {description && <p>{description}</p>}
        {children && <div className="mt-3">{children}</div>}
        {action && <div className="mt-4">{action}</div>}
      </div>
    </PanelBoundary>
  );
}
