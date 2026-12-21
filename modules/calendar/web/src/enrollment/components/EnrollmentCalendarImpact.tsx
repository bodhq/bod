import type {
  EnrollmentCalendarImpactRead,
  EnrollmentCalendarImpactRequest,
} from "@bod/api-client";
import type { EnrollmentImpactProps } from "@bod/school";

import { DateText, RecordRow, request, usePermissions, useTranslation } from "@bod/core";
import { EnrollmentImpactReview, EnrollmentImpactStudents } from "@bod/school";

const loadImpact = (body: EnrollmentCalendarImpactRequest, offset: number, signal: AbortSignal) =>
  request<EnrollmentCalendarImpactRead>("POST", "/api/v1/school-calendar/enrollment-impact", {
    body,
    query: { offset, limit: 30 },
    signal,
  });

export function EnrollmentCalendarImpact(props: EnrollmentImpactProps) {
  const { t } = useTranslation("calendar");
  if (!EnrollmentCalendarImpact.canAccess(usePermissions())) return null;
  return (
    <EnrollmentImpactReview
      {...props}
      agenda="calendar"
      title={t("enrollmentImpact.title")}
      description={t("enrollmentImpact.hint")}
      load={loadImpact}
      merge={(pages) => ({ ...pages[0], events: pages.flatMap((page) => page.events) })}
      count={(data) => data.events.length}
    >
      {(data) => (
        <ul className="ui-plain-list">
          {data.events.map((row) => (
            <RecordRow key={row.event_id} title={row.title}>
              <p>
                <DateText value={row.starts_at} includeTime />
                {" – "}
                <DateText value={row.ends_at} includeTime />
              </p>
              <EnrollmentImpactStudents preview={props.preview} students={row.students} />
            </RecordRow>
          ))}
        </ul>
      )}
    </EnrollmentImpactReview>
  );
}

EnrollmentCalendarImpact.canAccess = (can: ReturnType<typeof usePermissions>) =>
  can("calendar.write") || can("calendar.manage");
