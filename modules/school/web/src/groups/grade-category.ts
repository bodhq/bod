import type { Row } from "@bod/core";

import { i18n } from "@bod/core";

export function gradeCategory(row: Row) {
  return typeof row.grade_level === "number"
    ? i18n.t("school:rollover.gradeValue", { grade: row.grade_level })
    : undefined;
}
