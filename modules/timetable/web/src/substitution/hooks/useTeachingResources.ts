import { workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { workspaceApi } from "../../workspace/api";

export function useTeachingResources(
  day: string,
  {
    enabled = true,
    teachersOnly = false,
    refresh = false,
  }: { enabled?: boolean; teachersOnly?: boolean; refresh?: boolean } = {},
) {
  const years = useQuery({
    queryKey: [...workspaceKey, "planning-school-years"],
    queryFn: ({ signal }) => workspaceApi.schoolYears(signal),
    enabled,
    ...(refresh ? { staleTime: 0 } : {}),
  });
  // seznam vyucujicich plati pro celou skolu, i kdyz zvoleny den lezi mezi roky
  const yearId =
    years.data?.find((year) => year.starts_on <= day && day < year.ends_on)?.id ??
    (teachersOnly ? years.data?.[0]?.id : undefined);
  const resources = useQuery({
    queryKey: [...workspaceKey, "planning-resources", yearId],
    queryFn: ({ signal }) => workspaceApi.resources(yearId ?? "", signal),
    enabled: enabled && !!yearId,
    ...(refresh ? { staleTime: 0 } : {}),
  });
  return { years, resources };
}
