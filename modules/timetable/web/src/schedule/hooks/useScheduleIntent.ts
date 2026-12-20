import {
  isSchoolDate,
  monday,
  personIdFor,
  today,
  useAuthUser,
  useLinkIntent,
  usePermissions,
} from "@bod/core";
import { schoolQueries, schoolRole } from "@bod/school";
import { useQueryClient } from "@tanstack/react-query";

import { timetableMode } from "../../workspace/navigation";
import { prepareWeek, scheduleQueries } from "../queries";
import { childPreferenceKey, selectedChild } from "./useScheduleWorkspace";

export function useScheduleIntent() {
  const cache = useQueryClient();
  const can = usePermissions();
  const user = useAuthUser();
  useLinkIntent("/app/timetable", (params) => {
    if (!user || !can("timetable.read") || params.get("scheduleVariant") === "regular") return;
    if (timetableMode(params.get("view") ?? "", can, params) !== "schedule") return;
    const date = params.get("den") ?? "";
    const start = monday(isSchoolDate(date) ? date : today());
    let student = params.get("student") ?? "";
    if (schoolRole(user) === "parent") {
      if (!can("profile.self.read")) return;
      const children = cache.getQueryData(schoolQueries.children().queryKey);
      if (!children?.length) return;
      student = selectedChild(
        childPreferenceKey(user.id),
        children.map((child) => child.student_id),
        student,
      );
    } else if (student && student !== personIdFor(user)) return;
    prepareWeek(cache, start, student);
    void cache.prefetchQuery(scheduleQueries.lunch(start, student));
  });
}
