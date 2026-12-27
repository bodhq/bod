import type { usePersonalDay } from "../hooks/usePersonalDay";

import { ErrorState, Panel, PanelHeader, SectionLink, Skeleton, useTranslation } from "@bod/core";

import { useModuleLink } from "../../hooks/useModuleLink";
import { OverviewList, OverviewRow } from "./OverviewList";

export function PersonalAttendance({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  const link = useModuleLink();
  const { t } = useTranslation("overview");
  const { attendance, requests, pending, requestEnabled, studentQuery } = model;
  const records = attendance.data ?? [];
  const counts = (["present", "absent", "late", "released_early"] as const).map((status) => ({
    status,
    count: records.filter((record) => record.status === status).length,
  }));
  return (
    <Panel stack="compact">
      <PanelHeader
        title={t("attendance.title")}
        description={t("attendance.month")}
        actionLayout="inline"
        actions={
          <SectionLink href={link("classbook", `view=overview&${studentQuery}`)}>
            {t("attendance.details")}
          </SectionLink>
        }
      />
      {attendance.isError && <ErrorState error={attendance.error} onRetry={attendance.refetch} />}
      {requestEnabled && requests.isError && (
        <ErrorState error={requests.error} onRetry={requests.refetch} />
      )}
      {requestEnabled && requests.isSuccess && pending > 0 && (
        <OverviewList>
          <OverviewRow
            title={t("attendance.submitted", { count: pending })}
            action={
              <SectionLink href={link("classbook", `view=excuses&${studentQuery}`)}>
                {t("attendance.requests")}
              </SectionLink>
            }
          />
        </OverviewList>
      )}
      {attendance.isPending ? (
        <AttendancePlaceholder />
      ) : (
        attendance.isSuccess &&
        (records.length ? (
          <div className="overview-attendance">
            <div className="overview-distribution">
              <svg viewBox="0 0 100 100" aria-hidden="true">
                {counts.map(({ status, count }, index) => {
                  if (!count) return null;
                  const previous = counts
                    .slice(0, index)
                    .reduce((total, part) => total + part.count, 0);
                  const gap =
                    count === records.length ? 0 : Math.min(count / 2, records.length / 100);
                  return (
                    <circle
                      key={status}
                      data-kind={status}
                      cx="50"
                      cy="50"
                      r="45"
                      pathLength={records.length}
                      strokeDasharray={`${count - gap} ${records.length}`}
                      strokeDashoffset={-previous - gap / 2}
                    />
                  );
                })}
              </svg>
              <strong>{records.length}</strong>
              <span>{t("attendance.total")}</span>
            </div>
            <dl>
              {counts.map(({ status, count }) => (
                <div key={status} data-kind={status}>
                  <dt>{t(`attendance.${status}`)}</dt>
                  <dd>{count}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          <p className="overview-note">{t("attendance.noRecords")}</p>
        ))
      )}
    </Panel>
  );
}

export function AttendancePlaceholder() {
  return (
    <div className="overview-attendance" aria-hidden="true">
      <Skeleton variant="avatar" />
      <Skeleton count={4} />
    </div>
  );
}
