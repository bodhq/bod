import type { ResourceDefinition } from "@bod/core";

import { i18n as moduleI18n, useRecordData, useTranslation } from "@bod/core";

export function useAttendanceResource(resource: ResourceDefinition): ResourceDefinition {
  const { t } = useTranslation("classbook");
  const data = useRecordData(["absence_excuse_items", "absence_excuse_requests"]);
  const requests = new Map(data.rows("absence_excuse_requests").map((row) => [row.id, row]));
  const decisions = new Map<string, { decision: string; createdAt: string }>();
  for (const item of data.rows("absence_excuse_items")) {
    const request = requests.get(item.request_id);
    if (!request || request.status === "withdrawn") continue;
    const id = String(item.attendance_record_id);
    const createdAt = String(request.created_at);
    if (!decisions.has(id) || createdAt > (decisions.get(id)?.createdAt ?? ""))
      decisions.set(id, { decision: String(item.decision), createdAt });
  }
  return {
    ...resource,
    getValue: (field, row) => {
      if (field.name !== "status") return resource.getValue?.(field, row);
      if (row.status === "present") return { label: t("attendance.present"), tone: "neutral" };
      const kind =
        row.status === "late" ? "late" : row.status === "released_early" ? "early" : "absent";
      const minutes = row.status === "late" ? row.late_minutes : row.missed_minutes;
      const decision = decisions.get(String(row.id))?.decision;
      const state = row.is_excused
        ? "excused"
        : decision === "pending"
          ? "pending"
          : row.unexcused_at
            ? "unexcused"
            : !data.available("absence_excuse_items") || !data.available("absence_excuse_requests")
              ? "unavailable"
              : decision === "rejected"
                ? "rejected"
                : "unresolved";
      return {
        label: t(`attendance.${state}`),
        description: moduleI18n.t("classbook:copy.label2", {
          value0: t(`attendance.${kind}`),
          value1: minutes == null ? "" : t("attendance.minutes", { count: Number(minutes) }),
        }),
        tone:
          state === "excused"
            ? "success"
            : state === "rejected" || state === "unexcused"
              ? "danger"
              : state === "unavailable"
                ? "neutral"
                : "warning",
      };
    },
  };
}
