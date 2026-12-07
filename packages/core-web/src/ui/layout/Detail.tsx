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
}: {
  items: { key: string; label: ReactNode; value: ReactNode }[];
}) {
  if (!items.length) return null;
  return (
    <dl className="ui-detail-list">
      {items.map((item) => (
        <div key={item.key}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
