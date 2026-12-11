import {
  comparisonApiV1TimetableSnapshotComparisonGet,
  operationsApiV1TimetableTimetableVersionsVersionIdOperationsGet,
  overviewApiV1TimetableTimetableVersionsVersionIdOverviewGet,
  safeCloneApiV1TimetableTimetableVersionsVersionIdCloneCommandPost,
  safePublishApiV1TimetableTimetableVersionsVersionIdPublishCommandPost,
  snapshotApiV1TimetableTimetableVersionsVersionIdSnapshotsPost,
  snapshotsApiV1TimetableTimetableVersionsVersionIdSnapshotsGet,
  undoOperationApiV1TimetableOperationsOperationIdUndoPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const versionApi = {
  clone: async (
    options: Omit<
      NonNullable<
        Parameters<typeof safeCloneApiV1TimetableTimetableVersionsVersionIdCloneCommandPost>[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await safeCloneApiV1TimetableTimetableVersionsVersionIdCloneCommandPost({
        ...options,
        client: apiClient,
      }),
    ),
  publish: async (
    options: Omit<
      NonNullable<
        Parameters<typeof safePublishApiV1TimetableTimetableVersionsVersionIdPublishCommandPost>[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await safePublishApiV1TimetableTimetableVersionsVersionIdPublishCommandPost({
        ...options,
        client: apiClient,
      }),
    ),
  undo: async (
    options: Omit<
      NonNullable<Parameters<typeof undoOperationApiV1TimetableOperationsOperationIdUndoPost>[0]>,
      "client"
    >,
  ) =>
    apiData(
      await undoOperationApiV1TimetableOperationsOperationIdUndoPost({
        ...options,
        client: apiClient,
      }),
    ),
  operations: async (
    options: Omit<
      NonNullable<
        Parameters<typeof operationsApiV1TimetableTimetableVersionsVersionIdOperationsGet>[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await operationsApiV1TimetableTimetableVersionsVersionIdOperationsGet({
        ...options,
        client: apiClient,
      }),
    ),
  snapshot: async (
    options: Omit<
      NonNullable<
        Parameters<typeof snapshotApiV1TimetableTimetableVersionsVersionIdSnapshotsPost>[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await snapshotApiV1TimetableTimetableVersionsVersionIdSnapshotsPost({
        ...options,
        client: apiClient,
      }),
    ),
  snapshots: async (
    options: Omit<
      NonNullable<
        Parameters<typeof snapshotsApiV1TimetableTimetableVersionsVersionIdSnapshotsGet>[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await snapshotsApiV1TimetableTimetableVersionsVersionIdSnapshotsGet({
        ...options,
        client: apiClient,
      }),
    ),
  compare: async (
    options: Omit<
      NonNullable<Parameters<typeof comparisonApiV1TimetableSnapshotComparisonGet>[0]>,
      "client"
    >,
  ) =>
    apiData(await comparisonApiV1TimetableSnapshotComparisonGet({ ...options, client: apiClient })),
};

export async function getVersionOverview(versionId: string, signal?: AbortSignal) {
  return apiData(
    await overviewApiV1TimetableTimetableVersionsVersionIdOverviewGet({
      client: apiClient,
      signal,
      path: { version_id: versionId },
    }),
  );
}
