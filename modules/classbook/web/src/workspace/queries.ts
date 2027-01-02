import { workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

import { getExcuseDetail, getExcuseInbox, getMyExcuses } from "../excuses/api";
import { getLessonDetail, getMyLessons } from "../journal/api";

export const classbookQueries = {
  myExcuses: () =>
    queryOptions({
      queryKey: [...workspaceKey, "my-excuses"],
      queryFn: ({ signal }) => getMyExcuses(signal),
    }),
  excuseDetail: (id: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "excuse-detail", id],
      queryFn: ({ signal }) => getExcuseDetail(id, signal),
      enabled: !!id,
    }),
  inbox: () =>
    queryOptions({
      queryKey: [...workspaceKey, "excuse-inbox"],
      queryFn: ({ signal }) => getExcuseInbox(signal),
      select: (requests) =>
        requests
          .filter(
            (request) =>
              request.status === "open" &&
              (request.pending_count > 0 || request.announced_from != null),
          )
          .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)),
    }),
  lessonAttendance: (entry: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "lesson-attendance", entry],
      enabled: !!entry,
      gcTime: 0,
      queryFn: async ({ signal }) => {
        const { participants } = await getLessonDetail(entry, signal);
        // v prehledu neuchovavej jmena, poznamky ani duvody absence
        return participants.map(
          ({ attendance }) =>
            attendance && {
              status: attendance.status,
              excuse_state: attendance.is_excused
                ? ("excused" as const)
                : attendance.unexcused_at
                  ? ("unexcused" as const)
                  : ("unresolved" as const),
            },
        );
      },
    }),
  lessons: (period?: { from: string; to: string }) =>
    queryOptions({
      queryKey: [...workspaceKey, "my-lessons", ...(period ? [period.from, period.to] : [])],
      queryFn: ({ signal }) => getMyLessons(signal, period),
    }),
};
