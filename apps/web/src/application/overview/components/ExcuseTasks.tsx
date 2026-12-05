"use client";

import { ButtonLink } from "@/core/ui/actions/Button";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { EmptyState } from "@/core/ui/feedback/EmptyState";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";
import { ExcuseRequestRow } from "@/modules/classbook/components/ExcuseRequestRow";

import { useExcuseTasks } from "../hooks/useExcuseTasks";

export function ExcuseTasks() {
  const { enabled, query, requests } = useExcuseTasks();
  if (!enabled) return null;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title="Omluvenky k vyřízení"
        actions={<ButtonLink href="/app/classbook?view=decide">Všechny omluvenky</ButtonLink>}
      />
      {query.isPending ? (
        <LoadingState>Načítám žádosti…</LoadingState>
      ) : query.isError ? (
        <ErrorState
          title="Omluvenky se nepodařilo načíst"
          error={query.error}
          onRetry={() => query.refetch()}
        />
      ) : (
        <>
          <BadgeGroup>
            <Badge tone={requests.length ? "info" : "neutral"}>
              Čeká na vyřízení: {requests.length}
            </Badge>
          </BadgeGroup>
          {requests.length ? (
            <ul className="excuse-request-list dashboard-requests">
              {requests.slice(0, 3).map((request) => (
                <ExcuseRequestRow
                  key={request.id}
                  request={request}
                  studentName={request.student_name}
                  pendingHours={request.pending_count}
                  period={
                    request.starts_at && request.ends_at
                      ? { from: request.starts_at, to: request.ends_at }
                      : undefined
                  }
                  actions={
                    <ButtonLink
                      href={`/app/classbook?view=decide&request=${encodeURIComponent(request.id)}`}
                    >
                      Vyřídit žádost
                    </ButtonLink>
                  }
                />
              ))}
            </ul>
          ) : (
            <EmptyState title="Žádné omluvenky k vyřízení" />
          )}
          {requests.length > 3 && <p>Zobrazeny 3 nejstarší žádosti z {requests.length}.</p>}
        </>
      )}
    </Panel>
  );
}
