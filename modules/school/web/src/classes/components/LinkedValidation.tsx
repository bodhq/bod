import type { EnrollmentValidationIssue, ImportValidationIssue } from "@bod/api-client";

import { DateText, useTranslation } from "@bod/core";

// pro nalez s cestou k oprave, zachovej vazbu na kontrolovany zaznam.
export function LinkedValidation({
  issues,
}: {
  issues: (EnrollmentValidationIssue | ImportValidationIssue)[];
}) {
  const { t } = useTranslation("school");
  const capacity = issues.find((issue) => issue.reason === "timetable_room_capacity");
  const first = capacity?.context.first_date;
  return (
    <div role="alert">
      <p>{t(capacity ? "enrollment.roomCapacity" : "import.linkedValidation")}</p>
      {typeof first === "string" && (
        <p>
          {t("enrollment.firstConflict")} <DateText value={first} />
        </p>
      )}
    </div>
  );
}
