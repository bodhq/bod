import { workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { workspaceApi } from "../../workspace/api";

export function useTeachingResources(day: string, enabled = true) {
  const years = useQuery({
    queryKey: [...workspaceKey, "planning-school-years"],
    queryFn: ({ signal }) => workspaceApi.schoolYears(signal),
    enabled,
  });
  const yearId = years.data?.find((year) => year.starts_on <= day && day < year.ends_on)?.id;
  const resources = useQuery({
    queryKey: [...workspaceKey, "planning-resources", yearId],
    queryFn: ({ signal }) => workspaceApi.resources(yearId ?? "", signal),
    enabled: enabled && !!yearId,
  });
  return { years, resources };
}
