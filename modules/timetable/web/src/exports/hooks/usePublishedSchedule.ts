import { addDays, personIdFor, useAuthUser, useTranslation, workspaceKey } from "@bod/core";
import { schoolRole } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { exportApi } from "../api";
import { type PermanentScope, permanentSheet, publishedContent } from "../permanent-export";

export type PublishedSelection = {
  from: string;
  studentId?: string;
  selection: string;
  groupIds: string[];
  initialWeek?: string;
  initialVersion?: string;
};

export function usePublishedTemplate(
  {
    from,
    studentId = "",
    initialVersion = "",
    initialWeek = "",
  }: Omit<PublishedSelection, "selection" | "groupIds">,
  enabled = true,
  range = 56,
) {
  const [version, setVersion] = useState(initialVersion);
  const [week, setWeek] = useState(initialWeek);
  const query = useQuery({
    queryKey: [...workspaceKey, "published-templates", from, studentId, range],
    enabled,
    staleTime: 30000,
    queryFn: ({ signal }) => exportApi.templates(from, addDays(from, range), studentId, signal),
  });
  const template =
    query.data?.find((item) => item.version.id === version) ??
    query.data?.find(
      (item) =>
        (!item.version.valid_from || item.version.valid_from <= from) &&
        (!item.version.valid_to || item.version.valid_to > from),
    ) ??
    query.data?.[0];
  const cycle = template?.cycle_weeks.some((entry) => entry.id === week) ? week : "";
  return { query, template, week: cycle, setWeek, setVersion };
}

export function usePublishedSchedule(
  state: ReturnType<typeof usePublishedTemplate>,
  { selection, groupIds }: Pick<PublishedSelection, "selection" | "groupIds">,
) {
  const user = useAuthUser();
  const person = personIdFor(user);
  const { i18n } = useTranslation("timetable");
  const role = schoolRole(user);
  const { template, week } = state;
  const [kind, entity] = selection.split(":");
  const scope: PermanentScope =
    role === "student" || role === "parent"
      ? "student"
      : kind === "teacher" || kind === "room"
        ? kind
        : kind === "class" || kind === "group"
          ? "group"
          : role === "teacher"
            ? "teacher"
            : "group";
  const sheet = useMemo(() => {
    if (!template) return null;
    const selectedGroups = [
      ...new Set(
        [
          entity,
          ...groupIds,
          ...template.entries
            .filter((entry) => kind === "class" && entry.group_source_class_id === entity)
            .map((entry) => entry.group_id),
        ].filter((value): value is string => !!value),
      ),
    ];
    if (kind === "class") {
      const divisions = new Set(
        template.entries
          .filter((entry) => selectedGroups.includes(entry.group_id))
          .map((entry) => entry.group_division_id)
          .filter(Boolean),
      );
      for (const entry of template.entries)
        if (entry.group_division_id && divisions.has(entry.group_division_id))
          selectedGroups.push(entry.group_id);
    }
    return permanentSheet(
      publishedContent(template),
      scope,
      entity || person || "",
      week,
      selectedGroups,
      i18n.resolvedLanguage,
    );
  }, [template, kind, entity, groupIds, scope, person, week, i18n.resolvedLanguage]);
  const ready = !!sheet?.days.some((day) => day.cells.some((cell) => cell.length));

  return { ...state, scope, sheet, ready };
}
