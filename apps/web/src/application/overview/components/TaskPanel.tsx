import type { ContentState } from "@bod/core";
import type { ReactNode } from "react";

import { AsyncList, Panel, PanelHeader, SectionLink } from "@bod/core";

import { PendingOverviewRow } from "./OverviewList";

// pro prehled ukolu, upravy ponech v agende ukolu.
export function TaskPanel<T>({
  title,
  description,
  summary,
  href,
  linkLabel,
  state,
  retry,
  limit = 3,
  empty,
  getKey,
  children,
}: {
  title: string;
  description?: string;
  summary?: ReactNode;
  href: string;
  linkLabel: string;
  state: ContentState<readonly T[]>;
  retry: () => unknown;
  limit?: number;
  empty: string;
  getKey: (item: T) => string;
  children: (item: T) => ReactNode;
}) {
  return (
    <Panel className="ui-stack" data-compact>
      <PanelHeader
        title={title}
        description={description}
        actionLayout="inline"
        actions={<SectionLink href={href}>{linkLabel}</SectionLink>}
      />
      <AsyncList
        state={state}
        onRetry={retry}
        limit={limit}
        getKey={getKey}
        label={title}
        className="ui-flat-list"
        empty={<p className="overview-note">{empty}</p>}
      >
        {(item) => (item.status === "loading" ? <PendingOverviewRow /> : children(item.data))}
      </AsyncList>
      {summary}
    </Panel>
  );
}
