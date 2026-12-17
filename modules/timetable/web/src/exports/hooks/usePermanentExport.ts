import type { VersionOverview } from "@bod/api-client/types.gen";
import type { GroupContext } from "@bod/school";
import type { PermanentScope } from "../permanent-export";

import { useTranslation } from "@bod/core";
import { sharedStudents } from "@bod/school";
import { useMemo, useState } from "react";

import { permanentChoices, permanentSheet } from "../permanent-export";

export function usePermanentExport(
  overview: VersionOverview,
  initialGroup: string,
  initialTeacher: string,
  groupContext: GroupContext,
) {
  const { t, i18n } = useTranslation("timetable");
  const [scope, setScope] = useState<PermanentScope>(initialTeacher ? "teacher" : "group");
  const [entity, setEntity] = useState(initialTeacher || initialGroup);
  const [week, setWeek] = useState("");
  const choices = permanentChoices(overview, scope).sort((a, b) =>
    a.label.localeCompare(b.label, i18n.resolvedLanguage, { numeric: true }),
  );
  const selected = choices.find((item) => item.value === entity) ?? choices[0];
  const sheet = useMemo(() => {
    const id = selected?.value ?? "";
    const group = groupContext.groups.find((row) => row.id === id);
    const groupIds =
      scope === "group" &&
      group?.membership_mode === "class_enrollment" &&
      groupContext.membershipAvailable
        ? [...new Set(overview.assignments.map((row) => row.group_id))].filter(
            (other) => other === id || sharedStudents(id, other, groupContext).length > 0,
          )
        : [id];
    return permanentSheet(overview, scope, id, week, groupIds, i18n.resolvedLanguage);
  }, [overview, scope, selected?.value, week, groupContext, i18n.resolvedLanguage]);
  return {
    scope,
    setScope: (value: PermanentScope) => {
      setScope(value);
      setEntity("");
    },
    choices,
    selected,
    setEntity,
    week,
    setWeek,
    sheet,
    groupLimited: scope === "group" && !groupContext.membershipAvailable,
    ready:
      !!selected &&
      !!sheet.slots.length &&
      sheet.days.some((day) => day.cells.some((cell) => cell.length)),
    status: t(
      overview.version.status === "draft"
        ? "planner.draftStatus"
        : overview.version.status === "published"
          ? "planner.publishedStatus"
          : "planner.closedStatus",
    ),
  };
}
