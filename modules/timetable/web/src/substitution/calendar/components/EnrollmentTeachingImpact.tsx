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
  LoadMore,
  RecordRow,
  Stack,
  SupportingText,
  usePageSeries,
  usePermissions,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { eventImpactQueries, impactLimits } from "../api";

export function EnrollmentTeachingImpact(props: EnrollmentImpactProps) {
  return EnrollmentTeachingImpact.canAccess(usePermissions()) ? (
    <TeachingImpact {...props} />
  ) : null;
}

EnrollmentTeachingImpact.canAccess = (can: ReturnType<typeof usePermissions>) =>
  can("school.manage") && (can("timetable.edit") || can("timetable.substitute"));

function TeachingImpact({ request, preview, disabled }: EnrollmentImpactProps) {
  const { t } = useTranslation("timetable");
  const names = useReferenceNames(["users"]);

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
  const query = usePageSeries(
    (offset) => eventImpactQueries.enrollment(body, offset, valid && !disabled),
    {
      size: impactLimits.enrollment,
      revision: (page) => page.teaching_revision,
      count: (p) => p.lessons.length,
      total: (p) => p.total,
      merge: (pages) => ({ ...pages[0], lessons: pages.flatMap((p) => p.lessons) }),
    },
  );
  return (
    <DetailSection title={t("eventImpact.enrollmentTitle")}>
      <Stack>
        <SupportingText>{t("eventImpact.enrollmentHint")}</SupportingText>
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
                  <p>
                    {t("eventImpact.groupsAffected", {
                      groups: query.data.affected_group_ids.length,
                      lessons: query.data.total,
                    })}
                  </p>
                  {query.data.blocking_reasons.length > 0 && (
                    <p role="alert">
                      {t("eventImpact.blockedMove", { count: query.data.blocking_reasons.length })}
                    </p>
                  )}
                  {query.data.warnings.includes("existing_substitution") && (
                    <p role="status">
                      {t("eventImpact.substitutions", { count: query.data.substitution_count })}
                    </p>
                  )}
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
                          {row.replacement_teacher_id ? (
                            <p>
                              {t("eventImpact.substitution")}{" "}
                              {names.users?.[row.original_teacher_id] &&
                              names.users?.[row.replacement_teacher_id]
                                ? t("eventImpact.teacherChange", {
                                    from: names.users[row.original_teacher_id] ?? "",
                                    to: names.users[row.replacement_teacher_id] ?? "",
                                  })
                                : names.users?.[row.replacement_teacher_id]}
                            </p>
                          ) : (
                            <p>
                              {row.change_type === "modified" && t("eventImpact.adjusted")}{" "}
                              {names.users?.[row.teacher_id]}
                            </p>
                          )}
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
                  <LoadMore {...query.continuation} />
                </>
              )
            )}
          </>
        )}
      </Stack>
    </DetailSection>
  );
}
