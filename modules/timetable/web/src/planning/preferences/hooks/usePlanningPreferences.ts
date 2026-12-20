import type { Row } from "@bod/core";
import type { PreferenceCode } from "../options";

import {
  removeRow,
  request,
  resourcePath,
  searchText,
  useConfirm,
  useQueryValue,
  useRecordCatalog,
  useRecordQuery,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { usePlanningData } from "../../../workspace/hooks/usePlanningData";
import { useVersionOverview } from "../../versions/hooks/useVersionOverview";
import { applyPreferenceDefaults, preferenceProfileQuery } from "../api";
import { preferenceCodes } from "../options";

export function usePlanningPreferences(version: Row) {
  const { t } = useTranslation("timetable");
  const profile = useQuery(preferenceProfileQuery);
  const command = usePlanningCommand();
  const [localEditing, setLocalEditing] = useState<{
    code: PreferenceCode;
    row?: Row;
    scope?: "teacher";
  } | null>(null);
  const query = useRecordQuery("timetable_preferences"),
    overview = useVersionOverview(String(version.id));
  const [requestedRule, setRequestedRule] = useQueryValue("rule");
  const requested = query.data?.find(
    (row) => row.id === requestedRule && row.timetable_version_id === version.id,
  );
  const editing: typeof localEditing =
    localEditing ?? (requested ? { code: requested.code as PreferenceCode, row: requested } : null);
  const setEditing = (next: typeof localEditing) => {
    setLocalEditing(next);
    if (!next) setRequestedRule("");
  };
  const planning = usePlanningData({
    collections: [
      "teaching_groups",
      ...((editing && ["prefer_near_office", "prefer_room"].includes(editing.code)) ||
      query.data?.some(
        (row) =>
          row.timetable_version_id === version.id &&
          ["prefer_near_office", "prefer_room"].includes(String(row.code)),
      )
        ? ["rooms"]
        : []),
    ],
    includeDirectory: false,
  });
  const { getResource } = useRecordCatalog(),
    refresh = useWorkspaceRefresh(),
    confirm = useConfirm();
  const resource = getResource("timetable_preferences");
  const isBaseRule = (row: Row) =>
    profile.data?.rules.some((rule) => rule.code === row.code && !rule.requires_target);
  const remove = useMutation({
    mutationFn: (row: Row) =>
      isBaseRule(row)
        ? request("PATCH", resourcePath(resource, row), { body: { weight: 0 } })
        : removeRow(resource, row),
    onSuccess: () => refresh(),
  });
  const install = useMutation({
    retry: false,
    mutationFn: () =>
      command(`preference-defaults:${version.id}`, overview.overview?.revision ?? "", {}, (body) =>
        applyPreferenceDefaults(String(version.id), body),
      ),
    onSuccess: () => refresh(),
  });
  const missingDefaults =
    profile.data?.rules.filter(
      (rule) =>
        !rule.requires_target &&
        !(query.data ?? []).some(
          (row) =>
            row.timetable_version_id === version.id &&
            row.code === rule.code &&
            (rule.code !== "lunch_break" ||
              (!(row.parameters as Row | null)?.group_id &&
                (row.parameters as Row | null)?.scope !== "teacher")),
        ),
    ) ?? [];
  const targets = {
    subject_id: overview.names.subjects ?? {},
    group_id: overview.names.teaching_groups ?? {},
    teaching_assignment_id: Object.fromEntries(
      overview.assignments.map((row) => [
        String(row.id),
        [
          overview.names.subjects?.[String(row.subject_id)],
          overview.names.teaching_groups?.[String(row.group_id)],
          overview.names.users?.[String(row.teacher_id)],
        ]
          .filter(Boolean)
          .join(" / "),
      ]),
    ),
  };
  const ruleName = (row: Row) => {
    const p = (row.parameters ?? {}) as Row;
    if (
      ["minimize_gaps", "avoid_late_ends", "minimize_transfers"].includes(String(row.code)) &&
      (p.scope === "teacher" || p.scope === "student" || p.scope === "both")
    )
      return t(`priority.scope.${p.scope}`);
    return (
      overview.names.users?.[String(p.teacher_id)] ??
      targets.teaching_assignment_id[String(p.teaching_assignment_id)] ??
      targets.subject_id[String(p.subject_id)] ??
      targets.group_id[String(p.group_id)] ??
      (row.code === "lunch_break"
        ? t(p.scope === "teacher" ? "priority.allTeachers" : "priority.allClasses")
        : t("commands.global"))
    );
  };
  const [category, setCategory] = useState("overview");
  const writable = version.status === "draft";
  const editingDefault = profile.data?.rules.find((rule) => rule.code === editing?.code);

  const rows = (query.data ?? []).filter((row) => row.timetable_version_id === version.id);
  const [localSearch, setLocalSearch] = useState("");
  const requestedCode = preferenceCodes.find((code) => code === requestedRule);
  const search = requestedCode ? t(`priority.${requestedCode}`) : localSearch;
  const setSearch = (value: string) => {
    setLocalSearch(value);
    if (requestedCode) setRequestedRule("");
  };
  const term = searchText(search);
  const cards = preferenceCodes
    .flatMap((code) => {
      const definition = profile.data?.rules.find((rule) => rule.code === code);
      if (
        !definition ||
        (category !== "overview" &&
          (definition.enforcement === "required") !== (category === "required"))
      )
        return [];
      const allRows = rows.filter((row) => row.code === code);
      const titleMatches = searchText(t(`priority.${code}`)).includes(term);
      const matchingRows = titleMatches
        ? allRows
        : allRows.filter((row) => searchText(ruleName(row)).includes(term));
      if (term && !titleMatches && !matchingRows.length) return [];
      return [
        {
          code,
          definition,
          allRows,
          matchingRows,
          addTeacherLunch:
            code === "lunch_break" &&
            allRows.length > 0 &&
            !allRows.some((row) => (row.parameters as Row)?.scope === "teacher"),
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.allRows.some((row) => Number(row.weight) > 0)) -
        Number(a.allRows.some((row) => Number(row.weight) > 0)),
    );
  return {
    search,
    setSearch,
    term,
    cards,
    profile,
    query,
    overview,
    editing,
    setEditing,
    planning,
    confirm,
    remove,
    install,
    missingDefaults,
    targets,
    ruleName,
    category,
    setCategory,
    writable,
    editingDefault,
    rows,
    loading: query.isPending || overview.loading || profile.isPending,
    error: query.error ?? overview.error ?? profile.error,
    retry: () => {
      void query.refetch();
      void profile.refetch();
      void overview.retry();
    },
  };
}
