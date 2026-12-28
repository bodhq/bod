import { useTranslation } from "@bod/core";

type Mark = {
  status: "present" | "absent" | "late" | "released_early";
  excuse_state: "not_required" | "excused" | "unexcused" | "pending" | "unresolved";
};

// cele zameskane hodiny a castecna nepritomnost se nesmi scitat
export function AttendanceSummary({
  records,
  staff = false,
}: {
  records: readonly (Mark | null)[];
  staff?: boolean;
}) {
  const { t } = useTranslation("overview");
  const absent = records.filter((row) => row?.status === "absent");
  const items = [
    ...(["unexcused", "unresolved", "pending", "excused"] as const).map((key) => ({
      key,
      count: absent.filter((row) => row?.excuse_state === key).length,
    })),
    ...(["late", "released_early"] as const).map((key) => ({
      key,
      count: records.filter((row) => row?.status === key).length,
    })),
    { key: "missing" as const, count: records.filter((row) => !row).length },
  ];
  return (
    <div className="overview-attendance" aria-live="polite">
      <div className="overview-absence-total">
        <strong>
          {absent.length} / {records.length}
        </strong>
        <span>{t(staff ? "attendance.missingStudents" : "attendance.missed")}</span>
      </div>
      <dl>
        {items
          .filter(
            ({ key, count }) => count || (!staff && (key === "excused" || key === "unexcused")),
          )
          .map(({ key, count }) => (
            <div key={key} data-kind={count ? key : undefined}>
              <dt>{t(key === "pending" ? "attendance.pendingReview" : `attendance.${key}`)}</dt>
              <dd>{count}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}
