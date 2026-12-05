"use client";

import { useState } from "react";

import { type AttendanceGrouping, groupAttendance } from "../attendance-overview";
import { useAttendanceData } from "./useAttendanceData";

export function useAttendanceOverview() {
  const attendance = useAttendanceData();
  const [grouping, setGrouping] = useState<AttendanceGrouping>("subjects");
  return {
    ...attendance,
    grouping,
    setGrouping,
    groups: groupAttendance(attendance.records, grouping),
  };
}
