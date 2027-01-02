import type { RetiredLessonRead } from "@bod/api-client";

import { addDays, request, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export function useRetiredLessons(from: string, to: string, studentId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...workspaceKey, "retired-lessons", from, to, studentId],
    enabled,
    queryFn: ({ signal }) =>
      request<RetiredLessonRead[]>("GET", "/api/v1/timetable/retired-lessons", {
        signal,
        query: {
          date_from: from,
          date_to: addDays(to, 1),
          ...(studentId ? { student_id: studentId } : {}),
        },
      }),
  });
}
