import {
  addDays,
  recordQueries,
  usePermissions,
  useRecordCatalog,
  useSchoolDay,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useOverviewApis } from "../api";

export function useSchoolTasks() {
  const {
    classbook: { getMyLessons },
  } = useOverviewApis();
  const can = usePermissions();
  const { getResource } = useRecordCatalog();
  const { day } = useSchoolDay();
  const lessonsEnabled = can("classbook.manage") && can("classbook.read");
  const draftsEnabled = can("timetable.edit");
  const lessons = useQuery({
    queryKey: [...workspaceKey, "school-open-lessons", day],
    queryFn: ({ signal }) =>
      getMyLessons(signal, { from: `${day.slice(0, 7)}-01`, to: addDays(day, 1) }),
    enabled: lessonsEnabled,
  });
  const drafts = useQuery({
    ...recordQueries.all(getResource("timetable_versions")),
    enabled: draftsEnabled,
  });
  const openLessons = (lessons.data ?? [])
    .filter((lesson) => lesson.status === "draft")
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const openVersions = (drafts.data ?? []).filter((version) => version.status === "draft");
  return { lessonsEnabled, draftsEnabled, lessons, drafts, openLessons, openVersions };
}
