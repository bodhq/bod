import {
  confirmPreviewApiV1TimetableChangePreviewsPreviewIdApplyPost,
  createPreviewApiV1TimetableTimetableVersionsVersionIdChangePreviewsPost,
  placementRecommendationsApiV1TimetableTimetableVersionsVersionIdPlacementRecommendationsPost,
  roomsForAssignmentApiV1TimetableTimetableVersionsVersionIdTeachingAssignmentsAssignmentIdSuitableRoomsGet,
  writePlacementsApiV1TimetableTimetableVersionsVersionIdPlacementsPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages } from "@bod/core";

export const placementApi = {
  recommend: async (
    options: Omit<
      NonNullable<
        Parameters<
          typeof placementRecommendationsApiV1TimetableTimetableVersionsVersionIdPlacementRecommendationsPost
        >[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await placementRecommendationsApiV1TimetableTimetableVersionsVersionIdPlacementRecommendationsPost(
        { ...options, client: apiClient },
      ),
    ),
  place: async (
    options: Omit<
      NonNullable<
        Parameters<typeof writePlacementsApiV1TimetableTimetableVersionsVersionIdPlacementsPost>[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await writePlacementsApiV1TimetableTimetableVersionsVersionIdPlacementsPost({
        ...options,
        client: apiClient,
      }),
    ),
  preview: async (
    options: Omit<
      NonNullable<
        Parameters<
          typeof createPreviewApiV1TimetableTimetableVersionsVersionIdChangePreviewsPost
        >[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await createPreviewApiV1TimetableTimetableVersionsVersionIdChangePreviewsPost({
        ...options,
        client: apiClient,
      }),
    ),
  applyPreview: async (
    options: Omit<
      NonNullable<
        Parameters<typeof confirmPreviewApiV1TimetableChangePreviewsPreviewIdApplyPost>[0]
      >,
      "client"
    >,
  ) =>
    apiData(
      await confirmPreviewApiV1TimetableChangePreviewsPreviewIdApplyPost({
        ...options,
        client: apiClient,
      }),
    ),
};

export const getSuitableRooms = (versionId: string, assignmentId: string, signal?: AbortSignal) =>
  collectPages(
    async (offset, limit) =>
      apiData(
        await roomsForAssignmentApiV1TimetableTimetableVersionsVersionIdTeachingAssignmentsAssignmentIdSuitableRoomsGet(
          {
            client: apiClient,
            path: { version_id: versionId, assignment_id: assignmentId },
            query: { offset, limit },
            signal,
          },
        ),
      ),
    signal,
  );
