import type { QualificationRemove, QualificationWrite } from "@bod/api-client/types.gen";

import {
  detailApiV1SchoolTeacherQualificationsTeacherIdSubjectIdGet,
  listingApiV1SchoolTeacherQualificationsGet,
  removeApiV1SchoolTeacherQualificationsTeacherIdSubjectIdRemovePost,
  saveApiV1SchoolTeacherQualificationsTeacherIdSubjectIdPut,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const qualificationApi = {
  list: async (teacherId: string, signal: AbortSignal) => {
    const result = [];
    for (let offset = 0; ; offset += 100) {
      const page = apiData(
        await listingApiV1SchoolTeacherQualificationsGet({
          client: apiClient,
          signal,
          query: { teacher_id: teacherId, offset, limit: 100 },
        }),
      );
      result.push(...page);
      if (page.length < 100) return result;
    }
  },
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
