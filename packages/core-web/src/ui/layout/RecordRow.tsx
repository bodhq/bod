import { Fragment, type ReactNode } from "react";

import { BadgeGroup } from "../feedback/Badge";
import { Skeleton } from "../feedback/Skeleton";

export function RecordRow({
  title,
  metadata,
  children,
  actions,
  pending = false,
}: {
  title?: ReactNode;
  metadata?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  pending?: boolean;
}) {
  return (
    <li className="ui-record-row">
      <div className="ui-record-content">
        {(title != null || pending) && <h3>{title ?? <Skeleton />}</h3>}
        {(metadata != null || pending) && (
          <BadgeGroup>
            {metadata ??
              (pending ? (
                <>
                  <Skeleton variant="badge" />
                  <Skeleton variant="badge" />
                </>
              ) : null)}
          </BadgeGroup>
        )}
        {children}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </li>
  );
}

export function DataRow<T>({
  value,
  title,
  fields,
  actions,
  children,
}: {
  value: import("../feedback/AsyncContent").ContentValue<T>;
  title: (data: T) => ReactNode;
  fields: readonly { key: string; render: (data: T) => ReactNode; skeleton?: boolean }[];
  actions?: (data: T) => ReactNode;
  children?: (data: T) => ReactNode;
}) {
  return (
    <RecordRow
      title={value.status === "ready" ? title(value.data) : <Skeleton />}
      metadata={fields.map((field) => (
        <Fragment key={field.key}>
          {value.status === "ready" ? (
            field.render(value.data)
          ) : field.skeleton === false ? null : (
            <Skeleton variant="badge" />
          )}
        </Fragment>
      ))}
      actions={value.status === "ready" ? actions?.(value.data) : undefined}
    >
      {value.status === "ready" ? children?.(value.data) : null}
    </RecordRow>
  );
}
