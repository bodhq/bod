import type { ResourceDefinition, Row } from "../types";

import { useMutation } from "@tanstack/react-query";

import { useAuthStore } from "../../auth/store";
import { i18n } from "../../i18n/runtime";
import { removeRow } from "../api";
import { useWorkspaceRefresh } from "./useWorkspaceRefresh";

export function useRemoveRecord() {
  const refresh = useWorkspaceRefresh();
  const version = useAuthStore((state) => state.sessionVersion);
  const { mutateAsync } = useMutation({
    retry: false,
    gcTime: 0,
    networkMode: "always",
    mutationFn: async ({
      resource,
      row,
      session,
    }: {
      resource: ResourceDefinition;
      row: Row;
      session: number;
    }) => {
      if (session !== useAuthStore.getState().sessionVersion)
        throw new Error(i18n.t("command.sessionChanged"));
      await removeRow(resource, row);
      if (session === useAuthStore.getState().sessionVersion) await refresh();
    },
  });
  return (resource: ResourceDefinition, row: Row) =>
    mutateAsync({ resource, row, session: version });
}
