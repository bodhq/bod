import type { DelegationChoices, DelegationCreate, DelegationRead } from "@bod/api-client";

import {
  delegationChoicesApiV1ClassbookTeacherDelegationsChoicesGet,
  listDelegationsApiV1ClassbookTeacherDelegationsGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, usePagedRows } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useClassbookCommand } from "../workspace/hooks/useClassbookCommand";

const path = "/api/v1/classbook/teacher-delegations";

export function useDelegationChoices(enabled: boolean) {
  return useQuery({
    queryKey: ["classbook", "delegation-choices"],
    enabled,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const all: DelegationChoices = { classes: [], teachers: [] };
      const limit = 100;
      for (let offset = 0; ; offset += limit) {
        signal.throwIfAborted();
        const page = apiData(
          await delegationChoicesApiV1ClassbookTeacherDelegationsChoicesGet({
            client: apiClient,
            signal,
            query: { offset, limit },
          }),
        );
        all.classes.push(...page.classes);
        all.teachers.push(...page.teachers);
        if (Math.max(page.classes.length, page.teachers.length) < limit) return all;
      }
    },
  });
}

export const useDelegations = () =>
  usePagedRows(
    (offset) => ({
      queryKey: ["classbook", "delegations", offset],
      queryFn: async ({ signal }) =>
        apiData(
          await listDelegationsApiV1ClassbookTeacherDelegationsGet({
            client: apiClient,
            signal,
            query: { offset, limit: 20 },
          }),
        ),
    }),
    20,
  );

export function useDelegationActions() {
  const command = useClassbookCommand();
  return {
    create: (body: Omit<DelegationCreate, "command_id">) => command({ path, body }),
    revoke: (row: DelegationRead) =>
      command({ path: `${path}/${row.id}/revoke`, body: { expected_revision: row.revision } }),
  };
}
