import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { RecordRow, Skeleton } from "@bod/core";

// pro skupinu radku prehledu, samostatny odkaz vloz pres OverviewLink.
export function OverviewList(props: Omit<ComponentPropsWithoutRef<"ul">, "className">) {
  return <ul {...props} className="ui-flat-list" />;
}

// pro prechod z prehledu, pro mistni zmenu pouzij NavigationButton.
export function OverviewLink({
  href,
  label,
  title,
  detail,
}: {
  href: string;
  label: string;
  title: string;
  detail?: ReactNode;
}) {
  return (
    <RecordRow title={title} open={{ href, label }}>
      {detail && <div className="overview-row-detail">{detail}</div>}
    </RecordRow>
  );
}

// pro jednu nactenou polozku, pri cekani pouzij PendingOverviewRow.
export function OverviewRow({
  title,
  detail,
  leading,
  action,
  open,
  current,
}: {
  title: ReactNode;
  detail?: ReactNode;
  leading?: ReactNode;
  action?: ReactNode;
  open?: ReactNode;
  current?: boolean;
}) {
  return (
    <li className="overview-row" data-current={current || undefined}>
      {leading && <div className="overview-row-leading">{leading}</div>}
      <div className="overview-row-copy">
        <h3>{title}</h3>
        {detail && <div className="overview-row-detail">{detail}</div>}
      </div>
      {open}
      {action && <div className="overview-row-action">{action}</div>}
    </li>
  );
}

// pri nacitani polozky, pro chybu pouzij ErrorState.
export function PendingOverviewRow({ timed = false }: { timed?: boolean }) {
  return <OverviewRow leading={timed && <Skeleton />} title={<Skeleton />} detail={<Skeleton />} />;
}
