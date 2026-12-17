import type { RetiredEnrollmentRead, RetiredMembershipRead } from "@bod/api-client";

import {
  classContextApiV1SchoolClassesClassIdContextGet,
  retiredEnrollmentHistoryApiV1SchoolStudentsStudentIdRetiredClassEnrollmentsGet,
  retiredMembershipHistoryApiV1SchoolStudentsStudentIdRetiredGroupMembershipsGet,
  studentContextApiV1SchoolStudentsStudentIdContextGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages, workspaceKey } from "@bod/core";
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
          { pageSize: 100 },
        ),
      enabled: !!classId && !!day,
      gcTime: 0,
    }),
  context: (student: string, year: string, day: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "student-context", student, year, day],
      queryFn: async ({ signal }) =>
        apiData(
          await studentContextApiV1SchoolStudentsStudentIdContextGet({
            client: apiClient,
            signal,
            path: { student_id: student },
            query: { school_year_id: year, on_date: day },
          }),
        ),
      enabled: !!student && !!year && !!day,
      gcTime: 0,
    }),
  retired: (student: string, kind: "classes" | "groups", offset: number) =>
    queryOptions({
      queryKey: [...workspaceKey, "student-retired", student, kind, offset],
      queryFn: async ({
        signal,
      }): Promise<Array<RetiredEnrollmentRead | RetiredMembershipRead>> => {
        const options = {
          client: apiClient,
          signal,
          path: { student_id: student },
          query: { offset, limit: 20 },
        };
        return kind === "classes"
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
      },
      gcTime: 0,
    }),
};
