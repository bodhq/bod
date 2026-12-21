import {
  isSchoolDate,
  monday,
  personIdFor,
  today,
  useAuthUser,
  useLinkIntent,
  usePermissions,
} from "@bod/core";
import { resolveChild, schoolQueries, schoolRole } from "@bod/school";
import { useQueryClient } from "@tanstack/react-query";

import { timetableMode } from "../../workspace/navigation";
import { prepareWeek, scheduleQueries } from "../queries";
import { childPreference, childPreferenceKey } from "./useScheduleWorkspace";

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
      const children = cache.getQueryState(schoolQueries.children().queryKey);
      if (
        children?.status !== "success" ||
        !children.data ||
        children.fetchStatus !== "idle" ||
        children.isInvalidated
      )
        return;
      const child = resolveChild(
        children.data,
        student,
        student ? "" : childPreference(childPreferenceKey(user.id)),
      );
      if (!child) return;
      student = child.student_id;
    } else if (student && student !== personIdFor(user)) return;
    prepareWeek(cache, start, student);
    void cache.prefetchQuery(scheduleQueries.lunch(start, student));
  });
}
