import { Fragment, type ReactNode } from "react";

import { Skeleton } from "../feedback/Skeleton";
import { ForwardIndicator } from "../navigation/ForwardIndicator";
import { Link } from "../navigation/Link";
import { contextSurface } from "../overlays/context-menu";
import { ValueGroup } from "./ValueText";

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

// pro polozku seznamu zaznamu, pro srovnani sloupcu pouzij DataTable.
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
          <ValueGroup>
            {metadata ??
              (pending ? (
                <>
                  <Skeleton variant="value" />
                  <Skeleton variant="value" />
                </>
              ) : null)}
          </ValueGroup>
        )}
        {children}
      </div>
      {destination && <ForwardIndicator className="ui-record-chevron" />}
      {actions && <div className="page-actions">{actions}</div>}
    </li>
  );
}

// pro souvisejici udaje na jednom radku, pro vice sloupcu se zahlavim pouzij DataTable.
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
            <Skeleton variant="value" />
          )}
        </Fragment>
      ))}
      actions={value.status === "ready" ? actions?.(value.data) : undefined}
    >
      {value.status === "ready" ? children?.(value.data) : null}
    </RecordRow>
  );
}
