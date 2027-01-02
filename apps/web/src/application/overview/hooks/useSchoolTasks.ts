import type { OverviewModel } from "../hooks/useOverview";

import { addDays, recordQueries, usePermissions, useRecordCatalog, useSchoolDay } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useOverviewApis } from "../api";

export function useSchoolTasks(display: Pick<OverviewModel, "records" | "drafts">) {
  const { classbook, timetable } = useOverviewApis();
  const can = usePermissions();
  const { resources } = useRecordCatalog();
  const versions = resources.find((item) => item.id === "timetable_versions");
  const { day } = useSchoolDay();
  const lessonsEnabled =
    display.records && !!classbook && can("classbook.manage") && can("classbook.read");
  const draftsEnabled =
    display.drafts &&
    !!versions &&
    !!timetable &&
    can("timetable.edit") &&
    can(versions.permission);
  const lessons = useQuery({
    ...(classbook?.classbookQueries.lessons({
      from: `${day.slice(0, 7)}-01`,
      to: addDays(day, 1),
    }) ?? { queryKey: ["overview", "no-journal"] }),
    enabled: lessonsEnabled,
  });
  const drafts = useQuery({
    ...(versions ? recordQueries.all(versions) : { queryKey: ["overview", "no-versions"] }),
    enabled: draftsEnabled,
  });
  const openVersions = (drafts.data ?? [])
    .filter((version) => version.status === "draft")
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
  return { lessonsEnabled, draftsEnabled, lessons, drafts, openVersions };
}
