import type { CreateDeadlinePolicy, DeadlinePoliciesRead } from "@bod/api-client";

import { request } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

const path = "/api/v1/classbook/absence-deadline-policies";

export function useDeadlinePolicies() {
  return useQuery({
    queryKey: ["classbook", path],
    queryFn: ({ signal }) => request<DeadlinePoliciesRead>("GET", path, { signal }),
  });
}

import { useClassbookCommand } from "../workspace/hooks/useClassbookCommand";

export function useCreateDeadlinePolicy() {
  const command = useClassbookCommand();
  return (body: Omit<CreateDeadlinePolicy, "command_id">) => command({ path, body });
}
