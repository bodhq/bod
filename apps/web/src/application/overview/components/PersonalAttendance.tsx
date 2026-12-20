import type { usePersonalDay } from "../hooks/usePersonalDay";

import {
  ButtonLink,
  ErrorState,
  Panel,
  PanelHeader,
  SectionLink,
  Skeleton,
  useTranslation,
} from "@bod/core";

import { OverviewList, OverviewRow, PendingOverviewRow } from "./OverviewList";

export function PersonalAttendance({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  const { t } = useTranslation("overview");
  const { attendance, requests, available, pending, requestEnabled, studentQuery } = model;
  const records = attendance.data ?? [];
  const counts = (["present", "absent", "late", "released_early"] as const).map((status) => ({
    status,
    count: records.filter((record) => record.status === status).length,
  }));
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
      {attendance.isPending ? (
        <div className="overview-attendance">
          <Skeleton variant="avatar" />
          <Skeleton count={4} />
        </div>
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
      <OverviewList>
        {requestEnabled && available > 0 && (
          <OverviewRow
            title={t("attendance.toExcuse", { count: available })}
            action={
              <ButtonLink variant="primary" href={`/app/classbook?view=attendance&${studentQuery}`}>
                {t("attendance.excuse")}
              </ButtonLink>
            }
          />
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
