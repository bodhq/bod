import type { ConfigurationWrite, PolicyWrite } from "@bod/api-client";

import {
  policiesApiV1AdminDataPoliciesGet,
  readConfigurationApiV1SystemConfigurationGet,
} from "@bod/api-client/sdk.gen";
import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "../api/client";
import { useCommandSession, useDomainCommand } from "../api/hooks/useDomainCommand";
import { apiData } from "../api/result";

export const systemQueries = {
  configuration: () =>
    queryOptions({
      queryKey: ["system-settings", "configuration"],
      queryFn: async ({ signal }) =>
        apiData(await readConfigurationApiV1SystemConfigurationGet({ client: apiClient, signal })),
    }),
  policies: () =>
    queryOptions({
      queryKey: ["system-settings", "data-policies"],
      queryFn: async ({ signal }) =>
        apiData(await policiesApiV1AdminDataPoliciesGet({ client: apiClient, signal })),
    }),
};

export function useSystemActions() {
  const command = useDomainCommand("system-settings");
  const checkSession = useCommandSession();
  const send = async (path: string, body: Record<string, unknown>) => {
    checkSession();
    const result = await command.mutateAsync({ method: "PUT", path, body });
    checkSession();
    return result;
  };
  return {
    configuration: (body: Omit<ConfigurationWrite, "command_id">) =>
      send("/api/v1/system/configuration", body),
    policy: (dataset: string, body: Omit<PolicyWrite, "command_id">) =>
      send(`/api/v1/admin/data-policies/${encodeURIComponent(dataset)}`, body),
  };
}
