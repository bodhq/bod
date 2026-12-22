import {
  batchApiV1TimetableLessonChangesBatchCommandPost,
  previewApiV1TimetableLessonChangesPreviewPost,
  recommendationsApiV1TimetableSubstitutionRecommendationsPost,
} from "@bod/api-client/sdk.gen";
import {
  zBatchApiV1TimetableLessonChangesBatchCommandPostBody,
  zSubstitutionPreviewRequest,
} from "@bod/api-client/zod.gen";
import { apiClient, apiData } from "@bod/core";

export const lessonChangeLimit = Math.min(
  zSubstitutionPreviewRequest.shape.changes.toJSONSchema().maxItems ?? Infinity,
  zBatchApiV1TimetableLessonChangesBatchCommandPostBody.shape.changes.toJSONSchema().maxItems ??
    Infinity,
);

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
