import type * as React from "react";

import { cn } from "../../utils";

export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}

// pro uspesne nactenou prazdnou oblast s dalsim krokem, pri selhani pouzij ErrorState.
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
    <div className={cn("ui-empty", className)} {...props}>
      {icon && (
        <div className="empty-icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <p className="empty-title">{title}</p>
      {description && <p>{description}</p>}
      {children && <div>{children}</div>}
      {action && <div className="page-actions">{action}</div>}
    </div>
  );
}
