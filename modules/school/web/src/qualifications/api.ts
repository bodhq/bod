import type { QualificationRemove, QualificationWrite } from "@bod/api-client/types.gen";

import {
  detailApiV1SchoolTeacherQualificationsTeacherIdSubjectIdGet,
  listingApiV1SchoolTeacherQualificationsGet,
  removeApiV1SchoolTeacherQualificationsTeacherIdSubjectIdRemovePost,
  saveApiV1SchoolTeacherQualificationsTeacherIdSubjectIdPut,
} from "@bod/api-client/sdk.gen";
import { zListingApiV1SchoolTeacherQualificationsGetQuery as listingQuery } from "@bod/api-client/zod.gen";
import { apiClient, apiData, collectPages, maxPageSize } from "@bod/core";

export const qualificationApi = {
  list: (teacherId: string, signal: AbortSignal) =>
    collectPages(
      async (offset, limit) =>
        apiData(
          await listingApiV1SchoolTeacherQualificationsGet({
            client: apiClient,
            signal,
            query: { teacher_id: teacherId, offset, limit },
          }),
        ),
      signal,
      { pageSize: maxPageSize(listingQuery) },
    ),
  detail: async (teacherId: string, subjectId: string, signal: AbortSignal) =>
    apiData(
      await detailApiV1SchoolTeacherQualificationsTeacherIdSubjectIdGet({
        client: apiClient,
        signal,
        path: { teacher_id: teacherId, subject_id: subjectId },
      }),
    ),
  save: async (teacherId: string, subjectId: string, body: QualificationWrite) =>
    apiData(
      await saveApiV1SchoolTeacherQualificationsTeacherIdSubjectIdPut({
        client: apiClient,
        path: { teacher_id: teacherId, subject_id: subjectId },
        body,
      }),
    ),
  remove: async (teacherId: string, subjectId: string, body: QualificationRemove) =>
    apiData(
      await removeApiV1SchoolTeacherQualificationsTeacherIdSubjectIdRemovePost({
        client: apiClient,
        path: { teacher_id: teacherId, subject_id: subjectId },
        body,
      }),
    ),
};
