import type { RetiredEnrollmentRead, RetiredMembershipRead } from "@bod/api-client";

import {
  classContextApiV1SchoolClassesClassIdContextGet,
  retiredEnrollmentHistoryApiV1SchoolStudentsStudentIdRetiredClassEnrollmentsGet,
  retiredMembershipHistoryApiV1SchoolStudentsStudentIdRetiredGroupMembershipsGet,
  studentContextApiV1SchoolStudentsStudentIdContextGet,
} from "@bod/api-client/sdk.gen";
import { zClassContextApiV1SchoolClassesClassIdContextGetQuery as classContextQuery } from "@bod/api-client/zod.gen";
import {
  apiClient,
  apiData,
  collectPages,
  i18n,
  maxPageSize,
  useAuthStore,
  workspaceKey,
} from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const studentQueries = {
  classroom: (classId: string, day: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "class-context", classId, day],
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) => {
            const page = apiData(
              await classContextApiV1SchoolClassesClassIdContextGet({
                client: apiClient,
                signal,
                path: { class_id: classId },
                query: { on_date: day, offset, limit },
              }),
            );
            return page.students;
          },
          signal,
          { pageSize: maxPageSize(classContextQuery) },
        ),
      enabled: !!classId && !!day,
      gcTime: 0,
    }),
  context: (student: string, year: string, day: string) =>
    queryOptions({
      queryKey: [
        ...workspaceKey,
        "student-context",
        student,
        year,
        day,
        useAuthStore.getState().sessionVersion,
      ],
      queryFn: async ({ signal }) => {
        const detail = apiData(
          await studentContextApiV1SchoolStudentsStudentIdContextGet({
            client: apiClient,
            signal,
            path: { student_id: student },
            query: { school_year_id: year, on_date: day },
          }),
        );
        if (detail.id !== student || detail.school_year_id !== year || detail.on_date !== day)
          throw new Error(i18n.t("school:student.unavailable"));
        return detail;
      },
      enabled: !!student && !!year && !!day,
      gcTime: 0,
    }),
  retired: (student: string, kind: "classes" | "groups", offset: number) =>
    queryOptions({
      queryKey: [
        ...workspaceKey,
        "student-retired",
        student,
        kind,
        offset,
        useAuthStore.getState().sessionVersion,
      ],
      queryFn: async ({
        signal,
      }): Promise<Array<RetiredEnrollmentRead | RetiredMembershipRead>> => {
        const options = {
          client: apiClient,
          signal,
          path: { student_id: student },
          query: { offset, limit: 20 },
        };
        const rows =
          kind === "classes"
            ? apiData(
                await retiredEnrollmentHistoryApiV1SchoolStudentsStudentIdRetiredClassEnrollmentsGet(
                  options,
                ),
              )
            : apiData(
                await retiredMembershipHistoryApiV1SchoolStudentsStudentIdRetiredGroupMembershipsGet(
                  options,
                ),
              );
        if (rows.some((row) => row.student_id !== student))
          throw new Error(i18n.t("school:student.unavailable"));
        return rows;
      },
      gcTime: 0,
    }),
};
