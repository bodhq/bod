import type { VersionOverview } from "@bod/api-client/types.gen";
import type { GroupContext } from "@bod/school";
import type { PermanentScope } from "./permanent-export";

import { addDays, dateLabel, useTranslation } from "@bod/core";
import { sharedStudents } from "@bod/school";
import { useMemo, useState } from "react";

import { permanentChoices, permanentSheet } from "./permanent-export";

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
    return permanentSheet(overview, scope, id, week, groupIds);
  }, [overview, scope, selected?.value, week, groupContext]);
  const from = overview.version.valid_from;
  const to = overview.version.valid_to;
  const validity =
    from && to
      ? t("permanent.validity", { from: dateLabel(from), to: dateLabel(addDays(to, -1)) })
      : from
        ? t("permanent.validFrom", { from: dateLabel(from) })
        : to
          ? t("permanent.validTo", { to: dateLabel(addDays(to, -1)) })
          : t("permanent.validityUnset");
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
    validity,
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
