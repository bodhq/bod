import { ChevronRight } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { BadgeGroup } from "../feedback/Badge";
import { Skeleton } from "../feedback/Skeleton";
import { Link } from "../navigation/Link";
import { contextSurface } from "../overlays/context-menu";

type Destination = { label: string } & ({ href: string } | { onClick: () => void });

function RecordTarget({ title, open }: { title: ReactNode; open: Destination }) {
  const content = (
    <>
      <span className="sr-only">{open.label} </span>
      {title}
    </>
  );
  return "href" in open ? (
    <Link className="ui-record-target" href={open.href}>
      {content}
    </Link>
  ) : (
    <button className="ui-record-target" type="button" tabIndex={0} onClick={open.onClick}>
      {content}
    </button>
  );
}

export function RecordRow({
  title,
  metadata,
  children,
  actions,
  open,
  pending = false,
}: {
  metadata?: ReactNode;
  children?: ReactNode;
  pending?: boolean;
} & (
  | { title: string; open: Destination; actions?: never }
  | { title?: ReactNode; open?: never; actions?: ReactNode }
)) {
  const destination = pending ? undefined : open;
  return (
    <li
      className="ui-record-row"
      data-interactive={destination ? true : undefined}
      {...(actions && !pending ? contextSurface : {})}
    >
      <div className="ui-record-content">
        {(title != null || pending) && (
          <h3>
            {destination ? (
              <RecordTarget title={title} open={destination} />
            ) : (
              (title ?? <Skeleton />)
            )}
          </h3>
        )}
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
      {destination && <ChevronRight className="ui-record-chevron" aria-hidden="true" />}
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
