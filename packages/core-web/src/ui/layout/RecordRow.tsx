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
        <h3>{title ?? (pending ? <Skeleton /> : null)}</h3>
        <BadgeGroup>
          {metadata ??
            (pending ? (
              <>
                <Skeleton variant="badge" />
                <Skeleton variant="badge" />
              </>
            ) : null)}
        </BadgeGroup>
        {children}
      </div>
      {actions}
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
