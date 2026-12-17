import type { EnrollmentImpactProps } from "@bod/school";

import {
  addDays,
  DateRangePicker,
  DateText,
  DetailSection,
  EmptyState,
  ErrorState,
  isSchoolDate,
  LoadingState,
  Pagination,
  RecordRow,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { eventImpactQueries } from "../api";

export function EnrollmentTeachingImpact(props: EnrollmentImpactProps) {
  return EnrollmentTeachingImpact.canAccess(usePermissions()) ? (
    <TeachingImpact {...props} />
  ) : null;
}

EnrollmentTeachingImpact.canAccess = (can: ReturnType<typeof usePermissions>) =>
  can("timetable.edit") || can("timetable.substitute");
function TeachingImpact({ request, preview, disabled }: EnrollmentImpactProps) {
  const { t } = useTranslation("timetable");
  const [offset, setOffset] = useState(0);
  const [period, setPeriod] = useState(() => ({
    from: preview.effective_on,
    to:
      [addDays(preview.effective_on, 13), addDays(preview.planned_until, -1)].sort()[0] ??
      preview.effective_on,
  }));
  const valid =
    isSchoolDate(period.from) &&
    isSchoolDate(period.to) &&
    period.from >= preview.effective_on &&
    period.from <= period.to &&
    period.to < preview.planned_until &&
    period.to <= addDays(period.from, 92);
  const body = {
    ...request,
    expected_preview_revision: preview.preview_revision,
    date_from: period.from,
    date_to: valid ? addDays(period.to, 1) : period.to,
  };
  const query = useQuery(eventImpactQueries.enrollment(body, offset, valid && !disabled));
  return (
    <DetailSection title={t("eventImpact.enrollmentTitle")}>
      <div className="ui-stack">
        <p>{t("eventImpact.enrollmentHint")}</p>
        {disabled ? (
          <p role="status">{t("eventImpact.refreshEnrollment")}</p>
        ) : (
          <>
            <DateRangePicker
              label={t("eventImpact.period")}
              value={period}
              min={preview.effective_on}
              max={addDays(preview.planned_until, -1)}
              onChange={(value) => {
                setPeriod(value);
                setOffset(0);
              }}
              error={valid ? undefined : t("eventImpact.invalidPeriod")}
            />
            {!valid ? null : query.isPending ? (
              <LoadingState />
            ) : query.error ? (
              <ErrorState error={query.error} onRetry={() => query.refetch()} />
            ) : (
              query.data && (
                <>
                  {!query.data.coverage_complete && (
                    <p role="alert">{t("eventImpact.incompleteEnrollment")}</p>
                  )}
                  {preview.confirmation_available && !query.data.preview_confirmation_available && (
                    <p role="alert">{t("eventImpact.refreshEnrollment")}</p>
                  )}
                  {!query.data.lessons.length ? (
                    <EmptyState title={t("eventImpact.noAffectedEnrollment")} />
                  ) : (
                    <ul className="ui-plain-list">
                      {query.data.lessons.map((row) => (
                        <RecordRow
                          key={`${row.timetable_entry_id}:${row.scheduled_date}`}
                          title={t("eventImpact.lessonCaption", {
                            subject: row.subject_name,
                            group: row.group_name,
                          })}
                        >
                          <p>
                            <DateText value={row.starts_at} includeTime />
                            {" – "}
                            <DateText value={row.ends_at} includeTime />
                          </p>
                          <p>
                            {t("eventImpact.membershipCounts", {
                              leaving: row.leaving_student_ids.length,
                              joining: row.joining_student_ids.length,
                            })}
                          </p>
                        </RecordRow>
                      ))}
                    </ul>
                  )}
                  <Pagination
                    offset={offset}
                    pageSize={30}
                    count={query.data.lessons.length}
                    total={query.data.total}
                    onChange={setOffset}
                    pending={query.isFetching}
                  />
                </>
              )
            )}
          </>
        )}
      </div>
    </DetailSection>
  );
}
