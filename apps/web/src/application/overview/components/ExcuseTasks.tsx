import type { ComponentType, ReactNode } from "react";

import {
  AsyncList,
  ButtonLink,
  EmptyState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  Skeleton,
  useExtension,
  useTranslation as useModuleTranslation,
  useTranslation,
  ValueGroup,
  ValueText,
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
        title={moduleI18n.t("application:copy.excuseRequestsToProcess")}
        actions={
          <div className="page-actions">
            <ButtonLink href="/app/classbook?view=students">{t("review.title")}</ButtonLink>
            <ButtonLink href="/app/classbook?view=decide">
              {moduleI18n.t("application:copy.allExcuseRequests")}
            </ButtonLink>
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
  useModuleTranslation("application");
  const {
    classbook: { ExcuseRequestRow, ExcuseRequestLoading },
  } = useOverviewApis();
  const { enabled, query, requests } = useExcuseTasks();
  if (!enabled) return null;
  return (
    <ExcuseTasksPanel>
      <ValueGroup>
        {query.data !== undefined ? (
          <ValueText tone={requests.length ? "warning" : "neutral"}>
            {moduleI18n.t("application:copy.waitingToBeProcessed")}
            {requests.length}
          </ValueText>
        ) : (
          <Skeleton variant="badge" />
        )}
      </ValueGroup>
      <AsyncList
        state={queryContent(query, () => requests)}
        onRetry={() => query.refetch()}
        label={moduleI18n.t("application:copy.excuseRequestsToProcess")}
        className="ui-plain-list"
        limit={3}
        empty={<EmptyState title={moduleI18n.t("application:copy.noExcuseRequestsToProcess")} />}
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
                  {moduleI18n.t("application:copy.processRequest")}
                </ButtonLink>
              }
            />
          )
        }
      </AsyncList>
      {requests.length > 3 && (
        <p>
          {moduleI18n.t("application:copy.showingThe3OldestRequestsOutOf")}
          {requests.length}
          {"."}
        </p>
      )}
    </ExcuseTasksPanel>
  );
}
