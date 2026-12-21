import type {
  EnrollmentAssignmentImpactRead,
  EnrollmentAssignmentImpactRequest,
} from "@bod/api-client";
import type { EnrollmentImpactProps } from "@bod/school";

import { DateText, RecordRow, request, usePermissions, useTranslation } from "@bod/core";
import { EnrollmentImpactReview, EnrollmentImpactStudents } from "@bod/school";

const loadImpact = (body: EnrollmentAssignmentImpactRequest, offset: number, signal: AbortSignal) =>
  request<EnrollmentAssignmentImpactRead>("POST", "/api/v1/assignments/enrollment-impact", {
    body,
    query: { offset, limit: 30 },
    signal,
  });

export function EnrollmentAssignmentImpact(props: EnrollmentImpactProps) {
  const { t } = useTranslation("assignments");
  if (!EnrollmentAssignmentImpact.canAccess(usePermissions())) return null;
  return (
    <EnrollmentImpactReview
      {...props}
      agenda="assignments"
      title={t("enrollmentImpact.title")}
      description={t("enrollmentImpact.hint")}
      load={loadImpact}
      merge={(pages) => ({ ...pages[0], assignments: pages.flatMap((page) => page.assignments) })}
      count={(data) => data.assignments.length}
    >
      {(data) => (
        <ul className="ui-plain-list">
          {data.assignments.map((row) => (
            <RecordRow key={row.assignment_id} title={row.title}>
              <p>
                {t("due")}
                {": "}
                <DateText value={row.due_at} includeTime />
              </p>
              <EnrollmentImpactStudents preview={props.preview} students={row.students} />
            </RecordRow>
          ))}
        </ul>
      )}
    </EnrollmentImpactReview>
  );
}

EnrollmentAssignmentImpact.canAccess = (can: ReturnType<typeof usePermissions>) =>
  can("assignments.write") || can("assignments.manage");
