import { queryOptions } from "@tanstack/react-query";

import { workspaceKey } from "@/core/records/api";

import { getChildren, getExcuseDetail, getExcuseInbox, getMyExcuses, getMyLessons } from "./api";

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
          .filter((request) => request.status === "open" && request.pending_count > 0)
          .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)),
    }),
  children: () =>
    queryOptions({
      queryKey: [...workspaceKey, "my-children"],
      queryFn: ({ signal }) => getChildren(signal),
    }),
  lessons: () =>
    queryOptions({
      queryKey: [...workspaceKey, "my-lessons"],
      queryFn: ({ signal }) => getMyLessons(signal),
    }),
};
