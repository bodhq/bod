import type { AttendanceGrouping } from "../attendance-overview";

import { summaryApiV1ClassbookAttendanceSummaryGet } from "@bod/api-client/sdk.gen";
import { addDays, apiClient, apiData, schoolDay, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { attendanceOptions } from "./useAttendanceData";
import { useAttendanceScope } from "./useAttendanceScope";
export function useAttendanceOverview() {
  const attendance = useAttendanceScope();
  const [grouping, setGroupingValue] = useState<AttendanceGrouping>("subjects");
  const [offset, setOffset] = useState(0);
  const query = useQuery({
    queryKey: [
      ...workspaceKey,
      "attendance-summary",
      attendance.student,
      attendance.period,
      grouping,
      offset,
    ],
    enabled: !!attendance.student && !attendance.rangeError && attendance.can("classbook.read"),
    queryFn: async ({ signal }) =>
      apiData(
        await summaryApiV1ClassbookAttendanceSummaryGet({
          client: apiClient,
          signal,
          query: {
            student_id: attendance.student,
            date_from: attendance.period.from,
            date_to: addDays(attendance.period.to, 1),
            group_by: grouping === "subjects" ? "subject" : "day",
            offset,
            limit: 20,
          },
        }),
      ),
  });
  const days =
    grouping === "days" && attendance.can("attendance.request")
      ? (query.data?.groups
          .flatMap((row) =>
            row.day && (row.unresolved_minutes || row.unexcused_minutes) ? [row.day] : [],
          )
          .sort() ?? [])
      : [];
  const details = useQuery({
    ...attendanceOptions(
      attendance.student,
      days[0] ?? attendance.period.from,
      days.at(-1) ?? attendance.period.to,
      true,
    ),
    enabled: days.length > 0 && !attendance.rangeError && attendance.can("classbook.read"),
  });
  const actions = new Map<string, { eligible: boolean; requests: Set<string> }>();
  for (const row of days.length && details.isSuccess ? details.data : []) {
    if (!row.starts_at || (!row.can_request_excuse && row.excuse_state !== "pending")) continue;
    const day = schoolDay(row.starts_at);
    if (!days.includes(day)) continue;
    const action = actions.get(day) ?? { eligible: false, requests: new Set<string>() };
    if (row.can_request_excuse) action.eligible = true;
    if (row.pending_request_id) action.requests.add(row.pending_request_id);
    actions.set(day, action);
  }
  return {
    actions,
    ...attendance,
    query,
    grouping,
    setGrouping: (value: AttendanceGrouping) => {
      setGroupingValue(value);
      setOffset(0);
    },
    offset,
    setOffset,
    setPeriod: (period: typeof attendance.period) => {
      attendance.setPeriod(period);
      setOffset(0);
    },
    setStudent: (id: string) => {
      attendance.setStudent(id);
      setOffset(0);
    },
  };
}
