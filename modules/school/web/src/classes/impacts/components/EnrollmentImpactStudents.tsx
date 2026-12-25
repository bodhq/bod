import type { EnrollmentImpactProps } from "./EnrollmentImpacts";

import { addDays, DateText, useTranslation } from "@bod/core";

// pro dotcene zaky, pro celkovy dopad pouzij EnrollmentImpactReview.
export function EnrollmentImpactStudents({
  preview,
  students,
}: {
  preview: EnrollmentImpactProps["preview"];
  students: readonly {
    student_id: string;
    direction?: "leaving" | "joining";
    in_recipient_snapshot: boolean;
    valid_from?: string;
    valid_to?: string;
  }[];
}) {
  const { t } = useTranslation("school");
  const names = new Map(preview.rows.map((row) => [row.student_id, row.student_name]));
  return (
    <ul>
      {students.map((row) => (
        <li
          key={`${row.student_id}:${row.direction ?? "recipient"}:${row.valid_from ?? ""}:${row.valid_to ?? ""}`}
        >
          <strong>{names.get(row.student_id) ?? t("agendaImpact.unknownStudent")}</strong>
          {row.direction && (
            <span>
              {": "}
              {t(row.direction === "joining" ? "agendaImpact.joining" : "agendaImpact.leaving")}
            </span>
          )}
          {", "}
          {t(row.in_recipient_snapshot ? "agendaImpact.recipient" : "agendaImpact.notRecipient")}
          {row.valid_from && row.valid_to && (
            <span>
              {", "}
              <DateText value={row.valid_from} />
              {" – "}
              <DateText value={addDays(row.valid_to, -1)} />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
