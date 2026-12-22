import { reportAccessApiV1RegistryReportProfilesAccessGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const reportAccessQuery = (session: number) =>
  queryOptions({
    queryKey: ["school-administration", "report-access", session],
    gcTime: 0,
    queryFn: async ({ signal }) =>
      apiData(
        await reportAccessApiV1RegistryReportProfilesAccessGet({ client: apiClient, signal }),
      ),
  });
