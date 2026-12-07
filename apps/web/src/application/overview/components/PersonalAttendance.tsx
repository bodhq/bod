import type { ReactNode } from "react";
import type { usePersonalDay } from "../hooks/usePersonalDay";

import {
  Badge,
  BadgeGroup,
  ButtonLink,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  RecordRow,
} from "@bod/core";

export function AttendancePanel({
  children,
  studentQuery = "",
}: {
  children?: ReactNode;
  studentQuery?: string;
}) {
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
      {children ?? (
        <ul className="dashboard-list">
          <RecordRow pending />
          <RecordRow pending />
        </ul>
      )}
    </Panel>
  );
}

export function PersonalAttendance({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  const { can, attendance, requests, available, pending, studentQuery } = model;
  if (!can("classbook.read")) return null;
  return (
    <AttendancePanel studentQuery={studentQuery}>
      {can("attendance.request") && (
        <ul className="dashboard-list" aria-label="Omlouvání a stav žádostí">
          <li className="dashboard-row">
            <div className="dashboard-record">
              <h3>Hodiny k omluvení</h3>
              {attendance.isError ? (
                <ErrorState
                  title="Hodiny k omluvení se nepodařilo načíst"
                  error={attendance.error}
                  onRetry={() => attendance.refetch()}
                />
              ) : (
                <BadgeGroup>
                  {attendance.isPending ? (
                    <LoadingState layout="inline">Načítám hodiny k omluvení…</LoadingState>
                  ) : (
                    <Badge tone={available ? "warning" : "neutral"}>
                      K omluvení: {available} hod.
                    </Badge>
                  )}
                  <Badge>Tento měsíc</Badge>
                </BadgeGroup>
              )}
            </div>
            {attendance.isSuccess && available > 0 && (
              <ButtonLink variant="primary" href={`/app/classbook?view=attendance&${studentQuery}`}>
                Omluvit hodiny
              </ButtonLink>
            )}
          </li>
          <li className="dashboard-row">
            <div className="dashboard-record">
              <h3>Moje omluvenky</h3>
              {requests.isError ? (
                <ErrorState
                  title="Stav žádostí se nepodařilo načíst"
                  error={requests.error}
                  onRetry={() => requests.refetch()}
                />
              ) : (
                <BadgeGroup>
                  {requests.isPending ? (
                    <LoadingState layout="inline">Načítám stav žádostí…</LoadingState>
                  ) : (
                    <Badge tone={pending ? "info" : "neutral"}>Čeká na vyřízení: {pending}</Badge>
                  )}
                </BadgeGroup>
              )}
            </div>
            <ButtonLink href={`/app/classbook?view=excuses&${studentQuery}`}>
              Zobrazit omluvenky
            </ButtonLink>
          </li>
        </ul>
      )}
    </AttendancePanel>
  );
}
