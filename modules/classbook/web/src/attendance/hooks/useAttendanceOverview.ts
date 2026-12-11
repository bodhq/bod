import type { AbsenceSummary } from "@bod/api-client";
import type { AttendanceGrouping } from "../attendance-overview";

import { addDays, request, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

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
    queryFn: ({ signal }) =>
      request<AbsenceSummary>("GET", "/api/v1/classbook/attendance-summary", {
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
  });
  return {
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
