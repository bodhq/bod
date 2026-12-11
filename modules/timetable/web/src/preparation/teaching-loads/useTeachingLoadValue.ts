import type { Row } from "@bod/core";

import {
  request,
  resourcePath,
  useRecordCatalog,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

export function useTeachingLoadValue({
  assignment,
  week,
  current,
}: {
  assignment: Row;
  week: Row;
  current?: Row;
}) {
  const { t } = useTranslation("timetable");
  const stored = current ? String(current.periods) : "";
  const previousStored = useRef(stored);
  const [value, setValue] = useState(stored);
  useEffect(() => {
    const previous = previousStored.current;
    setValue((draft) => (draft === previous ? stored : draft));
    previousStored.current = stored;
  }, [stored]);
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const dirty = value !== stored;
  const save = useMutation({
    mutationFn: async () => {
      const periods = Number(value);
      if (!value.trim() || !Number.isInteger(periods) || periods < 0)
        throw new Error(t("commands.invalidLoad"));
      const resource = getResource("teaching_assignment_weeks");
      if (current && resource.parsePatch)
        await request("PATCH", resourcePath(resource, current), {
          body: resource.parsePatch({ periods }),
        });
      else
        await request("POST", resource.path, {
          body: resource.parseCreate({
            teaching_assignment_id: assignment.id,
            cycle_week_id: week.id,
            periods,
          }),
        });
      await refresh();
    },
  });
  return {
    value,
    setValue: (next: string) => {
      setValue(next);
      save.reset();
    },
    dirty,
    save,
  };
}
