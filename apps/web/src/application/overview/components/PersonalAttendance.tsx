import type { usePersonalDay } from "../hooks/usePersonalDay";

import {
  ButtonLink,
  ErrorState,
  Panel,
  PanelHeader,
  SectionLink,
  useTranslation,
  ValueText,
} from "@bod/core";

import { OverviewList, OverviewRow, PendingOverviewRow } from "./OverviewList";

export function PersonalAttendance({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  const { t } = useTranslation("overview");
  const { attendance, requests, available, pending, requestEnabled, studentQuery } = model;
  const absences = attendance.data?.filter((record) => record.status === "absent").length ?? 0;
  return (
    <Panel className="ui-stack" data-compact>
      <PanelHeader
        title={t("attendance.title")}
        description={
          !model.scheduleEnabled && model.children?.data?.length === 1
            ? `${model.children.data[0]?.name}, ${t("attendance.month")}`
            : t("attendance.month")
        }
        actionLayout="inline"
        actions={
          <SectionLink href={`/app/classbook?view=overview&${studentQuery}`}>
            {t("attendance.details")}
          </SectionLink>
        }
      />
      {attendance.isError && <ErrorState error={attendance.error} onRetry={attendance.refetch} />}
      {requestEnabled && requests.isError && (
        <ErrorState error={requests.error} onRetry={requests.refetch} />
      )}
      <OverviewList>
        {attendance.isPending ? (
          <PendingOverviewRow />
        ) : (
          attendance.isSuccess && (
            <OverviewRow
              title={t(attendance.data.length ? "attendance.absences" : "attendance.noRecords", {
                count: absences,
              })}
              detail={
                requestEnabled &&
                available > 0 && (
                  <ValueText tone="warning">
                    {t("attendance.toExcuse", { count: available })}
                  </ValueText>
                )
              }
              action={
                requestEnabled &&
                available > 0 && (
                  <ButtonLink
                    variant="primary"
                    href={`/app/classbook?view=attendance&${studentQuery}`}
                  >
                    {t("attendance.excuse")}
                  </ButtonLink>
                )
              }
            />
          )
        )}
        {requestEnabled &&
          (requests.isPending ? (
            <PendingOverviewRow />
          ) : (
            requests.isSuccess &&
            pending > 0 && (
              <OverviewRow
                title={t("attendance.pending", { count: pending })}
                action={
                  <SectionLink href={`/app/classbook?view=excuses&${studentQuery}`}>
                    {t("attendance.requests")}
                  </SectionLink>
                }
              />
            )
          ))}
      </OverviewList>
    </Panel>
  );
}
