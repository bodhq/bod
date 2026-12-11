import type { CreateDeadlinePolicy, DeadlinePoliciesRead } from "@bod/api-client";

import { request, useDomainCommand } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

const path = "/api/v1/classbook/absence-deadline-policies";
export function useDeadlinePolicies() {
  return useQuery({
    queryKey: ["classbook", path],
    queryFn: ({ signal }) => request<DeadlinePoliciesRead>("GET", path, { signal }),
  });
}
export function useCreateDeadlinePolicy() {
  const command = useDomainCommand("classbook");
  return (body: Omit<CreateDeadlinePolicy, "command_id">) => command.mutateAsync({ path, body });
}
