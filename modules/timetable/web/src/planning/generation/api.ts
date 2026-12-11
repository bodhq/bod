import {
  acceptApiV1TimetableGenerationRunsRunIdAcceptPost,
  cancelApiV1TimetableGenerationRunsRunIdCancelPost,
  capabilitiesApiV1TimetableGenerationCapabilitiesGet,
  createRunApiV1TimetableTimetableVersionsVersionIdGenerationRunsPost,
  listRunsApiV1TimetableTimetableVersionsVersionIdGenerationRunsGet,
  restartApiV1TimetableGenerationRunsRunIdRestartPost,
  runPreviewApiV1TimetableGenerationRunsRunIdPreviewGet,
  runStatusApiV1TimetableGenerationRunsRunIdGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const generationApi = {
  preview: async (runId: string, signal?: AbortSignal) =>
    apiData(
      await runPreviewApiV1TimetableGenerationRunsRunIdPreviewGet({
        client: apiClient,
        path: { run_id: runId },
        signal,
      }),
    ),
  capabilities: async (signal?: AbortSignal) =>
    apiData(
      await capabilitiesApiV1TimetableGenerationCapabilitiesGet({ client: apiClient, signal }),
    ),
  generate: async (
    options: Omit<
      NonNullable<
        Parameters<typeof createRunApiV1TimetableTimetableVersionsVersionIdGenerationRunsPost>[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await createRunApiV1TimetableTimetableVersionsVersionIdGenerationRunsPost({
        ...options,
        client: apiClient,
      }),
    ),
  runs: async (
    options: Omit<
      NonNullable<
        Parameters<typeof listRunsApiV1TimetableTimetableVersionsVersionIdGenerationRunsGet>[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await listRunsApiV1TimetableTimetableVersionsVersionIdGenerationRunsGet({
        ...options,
        client: apiClient,
      }),
    ),
  run: async (
    options: Omit<
      NonNullable<Parameters<typeof runStatusApiV1TimetableGenerationRunsRunIdGet>[0]>,
      "client"
    >,
  ) =>
    apiData(await runStatusApiV1TimetableGenerationRunsRunIdGet({ ...options, client: apiClient })),
  acceptRun: async (
    options: Omit<
      NonNullable<Parameters<typeof acceptApiV1TimetableGenerationRunsRunIdAcceptPost>[0]>,
      "client"
    >,
  ) =>
    apiData(
      await acceptApiV1TimetableGenerationRunsRunIdAcceptPost({ ...options, client: apiClient }),
    ),
  cancelRun: async (
    options: Omit<
      NonNullable<Parameters<typeof cancelApiV1TimetableGenerationRunsRunIdCancelPost>[0]>,
      "client"
    >,
  ) =>
    apiData(
      await cancelApiV1TimetableGenerationRunsRunIdCancelPost({ ...options, client: apiClient }),
    ),
  restartRun: async (
    options: Omit<
      NonNullable<Parameters<typeof restartApiV1TimetableGenerationRunsRunIdRestartPost>[0]>,
      "client"
    >,
  ) =>
    apiData(
      await restartApiV1TimetableGenerationRunsRunIdRestartPost({ ...options, client: apiClient }),
    ),
};
