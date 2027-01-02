import { i18n, workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

import { getVersionOverview } from "./api";
export const versionQueries = {
  overview: (versionId: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "version-overview", versionId],
      queryFn: async ({ signal }) => {
        const overview = await getVersionOverview(versionId, signal);
        if (
          overview.version.id !== versionId ||
          overview.version.teaching_plan_id !== overview.plan.id
        )
          throw new Error(i18n.t("timetable:commands.changed"));
        return overview;
      },
      enabled: !!versionId,
    }),
};
