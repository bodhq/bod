import type { ConfigurationWrite, PolicyWrite } from "@bod/api-client";

import {
  policiesApiV1AdminDataPoliciesGet,
  readConfigurationApiV1SystemConfigurationGet,
} from "@bod/api-client/sdk.gen";
import { queryOptions } from "@tanstack/react-query";
import { useRef } from "react";

import { apiClient } from "../api/client";
import { useDomainCommand } from "../api/hooks/useDomainCommand";
import { apiData } from "../api/result";
import { useAuthStore } from "../auth/store";
import { useTranslation } from "../i18n/runtime";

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
  const version = useRef(useAuthStore.getState().sessionVersion).current;
  const { t } = useTranslation();
  const send = async (path: string, body: Record<string, unknown>) => {
    const check = () => {
      if (version !== useAuthStore.getState().sessionVersion)
        throw Object.assign(new Error(t("command.sessionChanged")), { status: 409 });
    };
    check();
    const result = await command.mutateAsync({ method: "PUT", path, body });
    check();
    return result;
  };
  return {
    configuration: (body: Omit<ConfigurationWrite, "command_id">) =>
      send("/api/v1/system/configuration", body),
    policy: (dataset: string, body: Omit<PolicyWrite, "command_id">) =>
      send(`/api/v1/admin/data-policies/${encodeURIComponent(dataset)}`, body),
  };
}
