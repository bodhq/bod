import type {
  BodClassbookPeriodSnapshotsSnapshotRead as Snapshot,
  SnapshotCreate,
} from "@bod/api-client";

import { listSnapshotsApiV1ClassbookPeriodSnapshotsGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, usePagedRows } from "@bod/core";

import { useClassbookCommand } from "../workspace/hooks/useClassbookCommand";

export type { Snapshot };

export const useSnapshots = (group: string) =>
  usePagedRows(
    (offset) => ({
      queryKey: ["classbook", "snapshots", group, offset],
      queryFn: async ({ signal }) =>
        apiData(
          await listSnapshotsApiV1ClassbookPeriodSnapshotsGet({
            client: apiClient,
            query: { group_id: group, offset, limit: 10 },
            signal,
          }),
        ),
      enabled: !!group,
      gcTime: 0,
    }),
    10,
  );

export function useCreateSnapshot() {
  const command = useClassbookCommand();
  return (body: Omit<SnapshotCreate, "command_id">) =>
    command({ path: "/api/v1/classbook/period-snapshots", body }) as Promise<Snapshot>;
}
