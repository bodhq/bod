import {
  batchApiV1TimetableLessonChangesBatchCommandPost,
  previewApiV1TimetableLessonChangesPreviewPost,
  recommendationsApiV1TimetableSubstitutionRecommendationsPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const substitutionApi = {
  previewSubstitution: async (
    options: Omit<
      NonNullable<Parameters<typeof previewApiV1TimetableLessonChangesPreviewPost>[0]>,
      "client"
    >,
  ) =>
    apiData(await previewApiV1TimetableLessonChangesPreviewPost({ ...options, client: apiClient })),
  applySubstitution: async (
    options: Omit<
      NonNullable<Parameters<typeof batchApiV1TimetableLessonChangesBatchCommandPost>[0]>,
      "client"
    >,
  ) =>
    apiData(
      await batchApiV1TimetableLessonChangesBatchCommandPost({ ...options, client: apiClient }),
    ),
  substitutes: async (
    options: Omit<
      NonNullable<
        Parameters<typeof recommendationsApiV1TimetableSubstitutionRecommendationsPost>[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await recommendationsApiV1TimetableSubstitutionRecommendationsPost({
        ...options,
        client: apiClient,
      }),
    ),
};
