"use client";
import { useQuery } from "@tanstack/react-query";

import { workspaceKey } from "@/core/records/api";
import { useRecordCatalog } from "@/core/records/catalog";
import { usePermissions } from "@/core/records/hooks";
import { recordQueries } from "@/core/records/queries";
import { addDays } from "@/core/time/school";
import { useSchoolDay } from "@/core/time/useSchoolClock";
import { getMyLessons } from "@/modules/classbook/api";

export function useSchoolTasks() {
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
