"use client";

import type { usePersonalDay } from "../hooks/usePersonalDay";

import { ButtonLink } from "@/core/ui/actions/Button";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";

export function PersonalAttendance({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  const { can, attendance, requests, available, pending, studentQuery } = model;
  if (!can("classbook.read")) return null;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title="Absence a omluvenky"
        actions={
          <ButtonLink href={`/app/classbook?view=overview&${studentQuery}`}>
            Přehled absence
          </ButtonLink>
        }
      />
      {can("attendance.request") && (
        <ul className="dashboard-list" aria-label="Omlouvání a stav žádostí">
          <li className="dashboard-row">
            {attendance.isPending ? (
              <LoadingState>Načítám hodiny k omluvení…</LoadingState>
            ) : attendance.isError ? (
              <ErrorState
                title="Hodiny k omluvení se nepodařilo načíst"
                error={attendance.error}
                onRetry={() => attendance.refetch()}
              />
            ) : (
              <>
                <div className="dashboard-record">
                  <h3>Hodiny k omluvení</h3>
                  <BadgeGroup>
                    <Badge tone={available ? "warning" : "neutral"}>
                      K omluvení: {available} hod.
                    </Badge>
                    <Badge>Tento měsíc</Badge>
                  </BadgeGroup>
                </div>
                {available > 0 && (
                  <ButtonLink
                    variant="default"
                    href={`/app/classbook?view=attendance&${studentQuery}`}
                  >
                    Omluvit hodiny
                  </ButtonLink>
                )}
              </>
            )}
          </li>
          <li className="dashboard-row">
            {requests.isPending ? (
              <LoadingState>Načítám stav žádostí…</LoadingState>
            ) : requests.isError ? (
              <ErrorState
                title="Stav žádostí se nepodařilo načíst"
                error={requests.error}
                onRetry={() => requests.refetch()}
              />
            ) : (
              <>
                <div className="dashboard-record">
                  <h3>Moje omluvenky</h3>
                  <BadgeGroup>
                    <Badge tone={pending ? "info" : "neutral"}>Čeká na vyřízení: {pending}</Badge>
                  </BadgeGroup>
                </div>
                <ButtonLink href={`/app/classbook?view=excuses&${studentQuery}`}>
                  Zobrazit omluvenky
                </ButtonLink>
              </>
            )}
          </li>
        </ul>
      )}
    </Panel>
  );
}
