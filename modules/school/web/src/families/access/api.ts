import type { AccessGrantCreate, AccessGrantRead, StudentAccessWrite } from "@bod/api-client";
import type { ApiError } from "@bod/core";

import {
  accessContextApiV1SchoolParentAccessGrantsContextParentIdStudentIdGet,
  contextApiV1SchoolStudentAccessContextsStudentIdGet,
  listingApiV1SchoolParentAccessGrantsGet,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  i18n,
  useAuthStore,
  useDomainCommand,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { queryOptions } from "@tanstack/react-query";
import { useRef } from "react";

const path = "/api/v1/school/parent-access-grants";
export const familyAccessQueries = {
  review: (offset: number) =>
    queryOptions({
      queryKey: [...workspaceKey, "family-grant-review", offset],
      gcTime: 0,
      queryFn: async ({ signal }) => {
        const result = await listingApiV1SchoolParentAccessGrantsGet({
          client: apiClient,
          signal,
          query: { review_required: true, offset, limit: 20 },
        });
        const rows = apiData(result);
        const total = result.response?.headers.get("X-Total-Count");
        return { rows, total: total ? Number(total) : undefined };
      },
    }),
  grants: (student: string, offset: number, reviewOnly = false) =>
    queryOptions({
      queryKey: [...workspaceKey, "family-grants", student, offset, reviewOnly],
      queryFn: async ({ signal }) => {
        const rows = apiData(
          await listingApiV1SchoolParentAccessGrantsGet({
            client: apiClient,
            signal,
            query: {
              student_id: student,
              offset,
              limit: 20,
              review_required: reviewOnly || undefined,
            },
          }),
        );
        if (rows.some((row) => row.student_id !== student))
          throw new Error(i18n.t("school:student.unavailable"));
        return rows;
      },
      gcTime: 0,
    }),
  context: (student: string, parent: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "family-grant-context", student, parent],
      queryFn: async ({ signal }) => {
        const data = apiData(
          await accessContextApiV1SchoolParentAccessGrantsContextParentIdStudentIdGet({
            client: apiClient,
            signal,
            path: { parent_id: parent, student_id: student },
          }),
        );
        if (data.student_id !== student || data.parent_id !== parent)
          throw new Error(i18n.t("school:student.unavailable"));
        return data;
      },
      enabled: !!parent,
      gcTime: 0,
    }),
  student: (student: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "student-access", student],
      queryFn: async ({ signal }) => {
        const data = apiData(
          await contextApiV1SchoolStudentAccessContextsStudentIdGet({
            client: apiClient,
            signal,
            path: { student_id: student },
          }),
        );
        if (data.student_id !== student) throw new Error(i18n.t("school:student.unavailable"));
        return data;
      },
      gcTime: 0,
    }),
};

export function useFamilyAccessActions() {
  const command = useDomainCommand("module-records");
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const { t } = useTranslation("school");
  const send = async (payload: Parameters<typeof command.mutateAsync>[0]) => {
    const check = () => {
      if (session !== useAuthStore.getState().sessionVersion)
        throw new Error(t("familyAccess.sessionChanged"));
    };
    check();
    try {
      const result = await command.mutateAsync(payload);
      check();
      return result;
    } catch (error) {
      const failure = error as ApiError;
      const message =
        failure.code === "RESOURCE_CONFLICT"
          ? "familyAccess.conflict"
          : failure.code === "VALIDATION_ERROR"
            ? "familyAccess.invalid"
            : null;
      if (!message) throw error;
      throw Object.assign(new Error(t(message), { cause: error }), {
        code: failure.code,
        reason: failure.reason,
        context: failure.context,
        status: failure.status,
      });
    }
  };
  return {
    create: (body: Omit<AccessGrantCreate, "command_id">) => send({ path, body }),
    revoke: (row: AccessGrantRead, reason: string) =>
      send({ path: `${path}/${row.id}/revoke`, body: { expected_revision: row.revision, reason } }),
    configure: (student: string, body: Omit<StudentAccessWrite, "command_id">) =>
      send({ method: "PUT", path: `/api/v1/school/student-access-contexts/${student}`, body }),
  };
}
