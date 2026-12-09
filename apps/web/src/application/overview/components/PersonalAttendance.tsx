import type { ReactNode } from "react";
import type { usePersonalDay } from "../hooks/usePersonalDay";

import {
  ButtonLink,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  RecordRow,
  useTranslation as useModuleTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

export function AttendancePanel({
  children,
  studentQuery = "",
}: {
  children?: ReactNode;
  studentQuery?: string;
}) {
  useModuleTranslation("application");
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={moduleI18n.t("application:copy.attendanceAndExcuses")}
        actions={
          <ButtonLink href={`/app/classbook?view=overview&${studentQuery}`}>
            {moduleI18n.t("application:copy.attendanceOverview")}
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
  useModuleTranslation("application");
  const { can, attendance, requests, available, pending, studentQuery } = model;
  if (!can("classbook.read")) return null;
  return (
    <AttendancePanel studentQuery={studentQuery}>
      {can("attendance.request") && (
        <ul
          className="dashboard-list"
          aria-label={moduleI18n.t("application:copy.excuseRequestsAndTheirStatus")}
        >
          <li className="dashboard-row">
            <div className="dashboard-record">
              <h3>{moduleI18n.t("application:copy.lessonsToExcuse")}</h3>
              {attendance.isError ? (
                <ErrorState
                  title={moduleI18n.t("application:copy.couldNotLoadLessonsToExcuse")}
                  error={attendance.error}
                  onRetry={() => attendance.refetch()}
                />
              ) : (
                <ValueGroup>
                  {attendance.isPending ? (
                    <LoadingState layout="inline">
                      {moduleI18n.t("application:copy.loadingLessonsToExcuse")}
                    </LoadingState>
                  ) : (
                    <ValueText tone={available ? "warning" : "neutral"}>
                      {moduleI18n.t("application:copy.toExcuse")}
                      {available} {moduleI18n.t("application:copy.periods")}
                    </ValueText>
                  )}
                  <ValueText>{moduleI18n.t("application:copy.thisMonth")}</ValueText>
                </ValueGroup>
              )}
            </div>
            {attendance.isSuccess && available > 0 && (
              <ButtonLink variant="primary" href={`/app/classbook?view=attendance&${studentQuery}`}>
                {moduleI18n.t("application:copy.excuseLessons")}
              </ButtonLink>
            )}
          </li>
          <li className="dashboard-row">
            <div className="dashboard-record">
              <h3>{moduleI18n.t("application:copy.myExcuseRequests")}</h3>
              {requests.isError ? (
                <ErrorState
                  title={moduleI18n.t("application:copy.couldNotLoadRequestStatuses")}
                  error={requests.error}
                  onRetry={() => requests.refetch()}
                />
              ) : (
                <ValueGroup>
                  {requests.isPending ? (
                    <LoadingState layout="inline">
                      {moduleI18n.t("application:copy.loadingRequestStatuses")}
                    </LoadingState>
                  ) : (
                    <ValueText tone={pending ? "info" : "neutral"}>
                      {moduleI18n.t("application:copy.waitingToBeProcessed")}
                      {pending}
                    </ValueText>
                  )}
                </ValueGroup>
              )}
            </div>
            <ButtonLink href={`/app/classbook?view=excuses&${studentQuery}`}>
              {moduleI18n.t("application:copy.viewExcuseRequests")}
            </ButtonLink>
          </li>
        </ul>
      )}
    </AttendancePanel>
  );
}
