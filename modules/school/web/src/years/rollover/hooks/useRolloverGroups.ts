import type { YearRolloverModel } from "./useYearRollover";

import { addDays, recordQueries, rowLabel, useRecordCatalog } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export function useRolloverGroups(m: YearRolloverModel) {
  const { getResource } = useRecordCatalog();
  const groups = useQuery(recordQueries.all(getResource("teaching_groups")));
  const memberships = useQuery(recordQueries.all(getResource("teaching_group_memberships")));
  const lastDay = m.source ? addDays(String(m.source.ends_on), -1) : "";
  const defaults = new Map(
    m.included
      .filter((row) => row.default_for_source)
      .map((row) => [row.source_class_id, row.target_name.trim()]),
  );
  const targets = new Map(m.included.map((row) => [row.key, row.target_name.trim()]));
  const students = new Map<string, string>();
  for (const enrollment of m.students) {
    const student = String(enrollment.student_id);
    const override = m.destinations[student];
    const target =
      override === undefined
        ? defaults.get(String(enrollment.class_id))
        : override
          ? targets.get(override)
          : null;
    if (target) students.set(student, target);
  }
  // kontrola explicitnich skupin k poslednimu dni roku, nezavisla na strankovani nahledu zaku
  const members = new Map<unknown, Set<string>>();
  for (const row of memberships.data ?? []) {
    if (String(row.valid_from) > lastDay || String(row.valid_to ?? "9999-12-31") <= lastDay)
      continue;
    const ids = members.get(row.group_id) ?? new Set<string>();
    ids.add(String(row.student_id));
    members.set(row.group_id, ids);
  }
  const byId = new Map(
    groups.data?.filter((row) => row.school_year_id === m.source?.id).map((row) => [row.id, row]),
  );
  const rows = (m.preview?.group_targets ?? []).map((target) => {
    const source = byId.get(target.source_group_id);
    const origin = "name_source" in target ? target.name_source : null;
    const nameSource =
      origin === "target_class"
        ? m.t("rollover.groupNameClass")
        : origin === "explicit"
          ? m.t("rollover.groupNameExplicit")
          : origin === "source_group"
            ? m.t("rollover.groupNameOriginal")
            : undefined;
    const counts = new Map<string, number>();
    if (source?.membership_mode === "explicit") {
      for (const id of members.get(source.id) ?? []) {
        const name = students.get(id);
        if (name && (!target.target_class_name || target.target_class_name === name))
          counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    const names = Array.from(counts, ([name, count]) =>
      m.t("rollover.classCount", { name, count }),
    ).join(", ");
    return {
      ...target,
      nameSource,
      source: source ? rowLabel(source) : m.t("rollover.unconfirmed"),
      classes: names || target.target_class_name || m.t("rollover.unconfirmed"),
    };
  });
  return {
    rows,
    pending: groups.isPending || memberships.isPending,
    error: groups.error ?? memberships.error,
    retry: () => Promise.all([groups.refetch(), memberships.refetch()]),
  };
}
