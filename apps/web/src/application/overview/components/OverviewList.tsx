import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { ItemTitle, RecordRow } from "@bod/core";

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

// bezne polozky sdileji radek s ostatnimi seznamy
export function OverviewRow({
  title,
  detail,
  action,
}: {
  title: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <RecordRow title={title} actions={action}>
      {detail && <div className="overview-row-detail">{detail}</div>}
    </RecordRow>
  );
}

export function PendingOverviewRow() {
  return <RecordRow pending />;
}

// rozvrh potrebuje samostatny sloupec pro cas a stav probihajici hodiny
export function ScheduleRow({
  title,
  detail,
  leading,
  action,
  open,
  current,
  upcoming,
}: {
  title: ReactNode;
  detail?: ReactNode;
  leading?: ReactNode;
  action?: ReactNode;
  open?: ReactNode;
  current?: boolean;
  upcoming?: boolean;
}) {
  return (
    <li
      className="overview-row"
      aria-current={current ? "time" : undefined}
      data-current={current || undefined}
      data-next={upcoming || undefined}
    >
      {leading && <div className="overview-row-leading">{leading}</div>}
      <div className="overview-row-copy">
        <ItemTitle>{title}</ItemTitle>
        {detail && <div className="overview-row-detail">{detail}</div>}
      </div>
      {open}
      {action && <div className="overview-row-action">{action}</div>}
    </li>
  );
}
