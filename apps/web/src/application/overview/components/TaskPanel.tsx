import type { ContentState } from "@bod/core";
import type { ReactNode } from "react";

import { AsyncList, DisclosureButton, Panel, PanelHeader, SectionLink, Skeleton } from "@bod/core";
import { useId, useState } from "react";

import { PendingOverviewRow } from "./OverviewList";

// pro prehled ukolu, upravy ponech v agende ukolu.
export function TaskPanel<T>({
  title,
  collapsible = false,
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
  collapsible?: boolean;
  description?: string;
  summary?: ReactNode;
  href: string;
  linkLabel: string;
  state: ContentState<readonly T[]>;
  retry: () => unknown;
  limit?: number;
  empty?: string;
  getKey: (item: T) => string;
  children: (item: T) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const compact = collapsible && state.status === "ready" && !state.refreshError;
  const canExpand = compact && state.data.length > 0;
  const waiting = collapsible && state.status === "loading";
  const showList =
    !(state.status === "ready" && !state.data.length && !state.refreshError && !empty) &&
    !waiting &&
    (!compact || (canExpand && expanded));
  return (
    <Panel
      stack="compact"
      surface="card"
      className={collapsible ? "overview-priority" : undefined}
      data-resolved={(compact && !canExpand) || undefined}
      aria-busy={waiting || undefined}
    >
      <PanelHeader
        title={
          canExpand ? (
            <DisclosureButton
              expanded={expanded}
              controls={listId}
              onClick={() => setExpanded(!expanded)}
            >
              {title}
            </DisclosureButton>
          ) : waiting ? (
            <>
              {title} <Skeleton variant="value" className="overview-pending-count" />
            </>
          ) : (
            title
          )
        }
        description={description}
        actionLayout={collapsible ? "wrap" : "inline"}
        actions={<SectionLink href={href}>{linkLabel}</SectionLink>}
      />
      <div hidden={!showList} id={listId}>
        {showList && (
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
        )}
      </div>
      {summary}
    </Panel>
  );
}
