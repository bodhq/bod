import type { PublishedTemplate, SubscriptionCreated, SubscriptionRead } from "@bod/api-client";

import { apiClient, apiVoid, request } from "@bod/core";

export const exportApi = {
  templates: (from: string, to: string, studentId: string, signal?: AbortSignal) =>
    request<PublishedTemplate[]>("GET", "/api/v1/timetable/published-templates", {
      signal,
      query: { date_from: from, date_to: to, ...(studentId ? { student_id: studentId } : {}) },
    }),
  calendar: (from: string, to: string, studentId: string) =>
    request<string>("GET", "/api/v1/timetable/calendar-export.ics", {
      query: { date_from: from, date_to: to, ...(studentId ? { student_id: studentId } : {}) },
    }),
  subscriptions: (signal?: AbortSignal) =>
    request<SubscriptionRead[]>("GET", "/api/v1/timetable/calendar-subscriptions", { signal }),
  subscribe: (studentId: string) =>
    request<SubscriptionCreated>("POST", "/api/v1/timetable/calendar-subscriptions", {
      body: studentId ? { student_id: studentId } : {},
    }),
  revoke: async (id: string) => {
    apiVoid(await apiClient.delete({ url: `/api/v1/timetable/calendar-subscriptions/${id}` }));
  },
};
