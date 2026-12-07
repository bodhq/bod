import type { ComponentType, ReactNode } from "react";

import {
  AsyncList,
  Badge,
  BadgeGroup,
  ButtonLink,
  EmptyState,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  Skeleton,
  useExtension,
  useTranslation,
} from "@bod/core";

import { useOverviewApis } from "../api";
import { useExcuseTasks } from "../hooks/useExcuseTasks";

export function ExcuseTasksPanel({ children }: { children?: ReactNode }) {
  const { t } = useTranslation("classbook");
  const LoadingRow =
    useExtension<ComponentType>("classbook.excuse-placeholder") ?? (() => <RecordRow pending />);
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title="Omluvenky k vyřízení"
        actions={
          <div className="page-actions">
            <ButtonLink href="/app/classbook?view=students">{t("review.title")}</ButtonLink>
            <ButtonLink href="/app/classbook?view=decide">Všechny omluvenky</ButtonLink>
          </div>
        }
      />
      {children ?? (
        <ul className="dashboard-list">
          <LoadingRow />
          <LoadingRow />
          <LoadingRow />
        </ul>
      )}
    </Panel>
  );
}

export function ExcuseTasks() {
  const {
    classbook: { ExcuseRequestRow, ExcuseRequestLoading },
  } = useOverviewApis();
  const { enabled, query, requests } = useExcuseTasks();
  if (!enabled) return null;
  return (
    <ExcuseTasksPanel>
      <BadgeGroup>
        {query.data !== undefined ? (
          <Badge tone={requests.length ? "warning" : "neutral"}>
            Čeká na vyřízení: {requests.length}
          </Badge>
        ) : (
          <Skeleton variant="badge" />
        )}
      </BadgeGroup>
      <AsyncList
        state={queryContent(query, () => requests)}
        onRetry={() => query.refetch()}
        label="Omluvenky k vyřízení"
        className="ui-plain-list"
        limit={3}
        empty={<EmptyState title="Žádné omluvenky k vyřízení" />}
        getKey={(request) => request.id}
      >
        {(item) =>
          item.status === "loading" ? (
            <ExcuseRequestLoading />
          ) : (
            <ExcuseRequestRow
              request={item.data}
              studentName={item.data.student_name}
              pendingHours={item.data.pending_count}
              period={
                item.data.starts_at && item.data.ends_at
                  ? { from: item.data.starts_at, to: item.data.ends_at }
                  : undefined
              }
              actions={
                <ButtonLink
                  href={`/app/classbook?view=decide&request=${encodeURIComponent(item.data.id)}`}
                >
                  Vyřídit žádost
                </ButtonLink>
              }
            />
          )
        }
      </AsyncList>
      {requests.length > 3 && <p>Zobrazeny 3 nejstarší žádosti z {requests.length}.</p>}
    </ExcuseTasksPanel>
  );
}
