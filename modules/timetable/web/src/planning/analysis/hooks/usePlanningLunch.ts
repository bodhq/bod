import { addDays, isSchoolDate, monday, today, useTranslation, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { getPlanningLunch } from "../api";

export function usePlanningLunch({
  versionId,
  revision,
  from,
  to,
  group,
  teacher,
}: {
  versionId: string;
  revision: string;
  from: string;
  to: string;
  group: string;
  teacher: string;
}) {
  const { t } = useTranslation("timetable");
  const current = today();
  const initial = from <= current && current < to ? current : from;
  const [chosen, setChosen] = useState<string | null>(null);
  const start = isSchoolDate(chosen ?? initial) ? monday(chosen ?? initial) : "";
  const end = start ? addDays(start, 7) : "";
  const scoped = !!(teacher || group);
  const query = useQuery({
    queryKey: [...workspaceKey, "planning-lunch", versionId, revision, start, end, group, teacher],
    enabled: !!start && scoped,
    queryFn: async ({ signal }) => {
      try {
        return await getPlanningLunch(
          versionId,
          {
            date_from: start,
            date_to: end,
            ...(teacher ? { teacher_id: teacher } : group ? { group_id: group } : {}),
          },
          signal,
        );
      } catch (error) {
        if (error instanceof Error && "reason" in error && error.reason === "invalid_lunch_scope")
          throw new Error(t("lunch.invalidScope"));
        throw error;
      }
    },
  });
  return { start, setChosen, scoped, query };
}
