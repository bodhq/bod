import { addDays, personIdFor, today, useAuthUser, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { exportApi } from "../../exports/api";

export function useTeachingChoices(enabled: boolean) {
  const user = useAuthUser();
  const query = useQuery({
    queryKey: [...workspaceKey, "own-teaching-choices", user?.id, today()],
    queryFn: ({ signal }) => exportApi.templates(today(), addDays(today(), 56), "", signal),
    enabled,
  });
  const entries = (query.data ?? [])
    .flatMap((template) => template.entries)
    .filter((entry) => entry.teacher_id === personIdFor(user));
  return {
    ...query,
    courses: [
      ...new Map(
        entries.map((entry) => [`${entry.group_id}:${entry.subject_id}`, entry]),
      ).entries(),
    ],
    rooms: [
      ...new Map(
        entries
          .filter((entry) => entry.room_id)
          .map((entry) => [entry.room_id as string, entry.room_name || entry.room_code || ""]),
      ).entries(),
    ],
    subjects: Object.fromEntries(entries.map((entry) => [entry.subject_id, entry.subject_name])),
    groups: Object.fromEntries(entries.map((entry) => [entry.group_id, entry.group_name])),
  };
}
