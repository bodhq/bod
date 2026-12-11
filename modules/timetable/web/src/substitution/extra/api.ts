import type {
  ExtraDecision,
  ExtraLessonContext,
  ExtraLessonRead,
  ExtraProposal,
  ExtraPublicRead,
} from "@bod/api-client";

import { request } from "@bod/core";

const path = "/api/v1/timetable/extra-lesson-requests";
export const extraApi = {
  list: (offset: number, signal?: AbortSignal) =>
    request<ExtraLessonRead[]>("GET", path, { query: { offset, limit: 20 }, signal }),
  context: (id: string, signal?: AbortSignal) =>
    request<ExtraLessonContext>("GET", `${path}/${id}/context`, { signal }),
  create: (body: ExtraProposal) => request<ExtraLessonContext>("POST", path, { body }),
  decide: (id: string, body: ExtraDecision) =>
    request<ExtraLessonRead>("POST", `${path}/${id}/decision`, { body }),
  published: (from: string, to: string, studentId: string, signal?: AbortSignal) =>
    request<ExtraPublicRead[]>("GET", "/api/v1/timetable/extra-lessons", {
      query: {
        date_from: from,
        date_to: to,
        include_cancelled: "true",
        ...(studentId ? { student_id: studentId } : {}),
      },
      signal,
    }),
};
