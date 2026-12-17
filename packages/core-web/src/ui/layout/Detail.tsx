import type { ReactNode } from "react";

import { BadgeGroup } from "../feedback/Badge";

export function DetailHeader({
  title,
  status,
  metadata,
}: {
  title: ReactNode;
  status?: ReactNode;
  metadata?: ReactNode;
}) {
  return (
    <header className="ui-detail-header">
      <div className="ui-detail-heading">
        <h3>{title}</h3>
        {status}
      </div>
      {metadata && <BadgeGroup>{metadata}</BadgeGroup>}
    </header>
  );
}

export function DetailSection({
  title,
  children,
  actions,
}: {
  title: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="ui-detail-section">
      <h3>{title}</h3>
      {children}
      {actions && <div className="ui-detail-section-actions">{actions}</div>}
    </section>
  );
}

export function DetailList({
  items,
  layout = "rows",
}: {
  items: { key: string; label: ReactNode; value: ReactNode; fullWidth?: boolean }[];
  layout?: "rows" | "columns" | "pairs";
}) {
  if (!items.length) return null;
  return (
    <dl className="ui-detail-list" data-layout={layout}>
      {items.map((item) => (
        <div key={item.key} data-full-width={item.fullWidth || undefined}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
