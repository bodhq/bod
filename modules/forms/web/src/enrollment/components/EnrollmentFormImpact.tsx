import type { EnrollmentFormImpactRead, EnrollmentFormImpactRequest } from "@bod/api-client";
import type { EnrollmentImpactProps } from "@bod/school";

import { DateText, RecordRow, request, usePermissions, useTranslation } from "@bod/core";
import { EnrollmentImpactReview, EnrollmentImpactStudents } from "@bod/school";

const loadImpact = (body: EnrollmentFormImpactRequest, offset: number, signal: AbortSignal) =>
  request<EnrollmentFormImpactRead>("POST", "/api/v1/forms/enrollment-impact", {
    body,
    query: { offset, limit: 30 },
    signal,
  });

export function EnrollmentFormImpact(props: EnrollmentImpactProps) {
  const { t } = useTranslation("forms");
  if (!EnrollmentFormImpact.canAccess(usePermissions())) return null;
  return (
    <EnrollmentImpactReview
      {...props}
      agenda="forms"
      title={t("enrollmentImpact.title")}
      description={t("enrollmentImpact.hint")}
      load={loadImpact}
      merge={(pages) => ({ ...pages[0], forms: pages.flatMap((page) => page.forms) })}
      count={(data) => data.forms.length}
    >
      {(data) => (
        <ul className="ui-plain-list">
          {data.forms.map((row) => (
            <RecordRow key={row.version_id} title={row.title}>
              <p>
                {t("version", { number: row.version_number })}
                {", "}
                {t("due")}
                {": "}
                <DateText value={row.due_at} includeTime />
              </p>
              <EnrollmentImpactStudents
                preview={props.preview}
                students={row.matching_student_ids.map((student_id) => ({
                  student_id,
                  in_recipient_snapshot: true,
                }))}
              />
            </RecordRow>
          ))}
        </ul>
      )}
    </EnrollmentImpactReview>
  );
}

EnrollmentFormImpact.canAccess = (can: ReturnType<typeof usePermissions>) =>
  can("forms.write") || can("forms.manage");
