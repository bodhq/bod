import type { AttendanceReviewRead, OwnAttendanceRead } from "@bod/api-client";

import { DateText, DetailList, useTranslation, ValueGroup, ValueText } from "@bod/core";

type DeadlineRecord = Pick<
  OwnAttendanceRead,
  | "deadline_at"
  | "submission_at"
  | "deadline_passed"
  | "submitted_after_deadline"
  | "submission_time_source"
> &
  Partial<
    Pick<AttendanceReviewRead, "reminder_at" | "reminder_due" | "escalation_at" | "escalation_due">
  >;

// pro termin souvisejici s dochazkou, pravidla zobraz samostatne.
export function AttendanceDeadline({
  record,
  showSignals = true,
}: {
  record: DeadlineRecord;
  showSignals?: boolean;
}) {
  const { t } = useTranslation("classbook");
  const values = [
    { key: "deadline", label: t("deadline.at"), value: record.deadline_at },
    { key: "submitted", label: t("deadline.submitted"), value: record.submission_at },
    { key: "reminder", label: t("deadline.reminder"), value: record.reminder_at },
    { key: "escalation", label: t("deadline.escalation"), value: record.escalation_at },
  ].filter((row) => !!row.value);
  return (
    <div className="ui-stack">
      {!record.deadline_at && <p>{t("deadline.noRule")}</p>}
      <DetailList
        layout="columns"
        items={values.map((row) => ({
          ...row,
          value: <DateText value={row.value ?? ""} includeTime />,
        }))}
      />
      {showSignals && (
        <ValueGroup>
          <DeadlineSignals record={record} />
        </ValueGroup>
      )}
      {record.submission_time_source && (
        <p>
          {t(
            record.submission_time_source === "notice"
              ? "deadline.noticeSource"
              : "deadline.itemSource",
          )}
        </p>
      )}
    </div>
  );
}
// pro upozorneni k terminum, zachovej textovy vyznam vedle barvy.
export function DeadlineSignals({ record }: { record: DeadlineRecord }) {
  const { t } = useTranslation("classbook");
  return (
    <>
      {record.deadline_passed && <ValueText tone="warning">{t("deadline.overdue")}</ValueText>}
      {record.submitted_after_deadline && (
        <ValueText tone="warning">{t("deadline.late_submission")}</ValueText>
      )}
      {record.reminder_due && <ValueText tone="warning">{t("deadline.reminder_due")}</ValueText>}
      {record.escalation_due && <ValueText tone="danger">{t("deadline.escalation_due")}</ValueText>}
    </>
  );
}
