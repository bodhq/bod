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
// pri otevreni celeho radku patri vedlejsi nabidka do menu, obsah ponech neinteraktivni.
export function RecordRow({
  title,
  metadata,
  badge,
  children,
  actions,
  menu,
  open,
  pending = false,
}: {
  metadata?: ReactNode;
  // kratky stav patri k nazvu, pocty a popis do metadata
  badge?: ReactNode;
  children?: ReactNode;
  pending?: boolean;
} & (
  | { title: string; open: Destination; menu?: ReactNode; actions?: never }
  | { title?: ReactNode; open?: never; menu?: never; actions?: ReactNode }
)) {
  const destination = pending ? undefined : open;
  return (
    <li
      className="ui-record-row"
      data-interactive={destination ? true : undefined}
      {...((actions || menu) && !pending ? contextSurface : {})}
    >
      <div className="ui-record-content">
        {(title != null || pending) && (
          <h3>
            {destination ? (
              <RecordTarget title={title} open={destination} />
            ) : (
              (title ?? <Skeleton />)
            )}
            {!pending && badge}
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
        {!(destination && menu) && children}
      </div>
      {destination && menu && <div className="ui-record-menu">{menu}</div>}
      {destination && <ForwardIndicator className="ui-record-chevron" />}
      {destination && menu && children && (
        <div className="ui-record-content ui-record-preview">{children}</div>
      )}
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
