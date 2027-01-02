import type {
  AdjustmentCreate,
  AdjustmentRead,
  AssessmentCoverage,
  ClassificationDraftRead,
  ClassificationReviewDraftCreate,
  ClassificationReviewDraftRead,
  CreateClassificationDraft,
  GradebookRead,
  GradeRead,
  RevokeAdjustment,
  TeachingAdjustment,
} from "@bod/api-client";

import { collectPages, i18n, request, useCommandSender } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

const path = "/api/v1/grading";

const pages = <T>(url: string, query: Record<string, string>, signal: AbortSignal) =>
  collectPages(
    (offset, limit) => request<T[]>("GET", url, { signal, query: { ...query, offset, limit } }),
    signal,
  );

async function studentPages<T extends { student_id: string }>(
  url: string,
  query: Record<string, string> & { student_id: string },
  signal: AbortSignal,
) {
  const rows = await pages<T>(url, query, signal);
  return rows.filter((row) => row.student_id === query.student_id);
}

export const academicQueries = {
  course: (
    grade: Pick<GradeRead, "group_id" | "subject_id" | "period_from" | "period_to" | "graded_on">,
    enabled: boolean,
  ) =>
    queryOptions({
      queryKey: [
        "grading",
        "academic-course",
        grade.group_id,
        grade.subject_id,
        grade.period_from,
        grade.period_to,
        grade.graded_on,
      ],
      enabled,
      gcTime: 0,
      queryFn: async ({ signal }) => {
        const book = await request<GradebookRead>("GET", `${path}/gradebook`, {
          signal,
          query: {
            group_id: grade.group_id,
            subject_id: grade.subject_id,
            period_from: grade.period_from,
            period_to: grade.period_to,
            roster_on: grade.graded_on,
            student_limit: 1,
            grade_limit: 1,
            assessment_limit: 1,
          },
        });
        if (
          !book.school_year_id ||
          book.group_id !== grade.group_id ||
          book.subject_id !== grade.subject_id ||
          book.period_from !== grade.period_from ||
          book.period_to !== grade.period_to
        )
          throw new Error(i18n.t("grading:previewChanged"));
        return book;
      },
    }),
  sources: (grade: GradeRead) =>
    queryOptions({
      queryKey: [
        "grading",
        "academic-sources",
        grade.student_id,
        grade.group_id,
        grade.subject_id,
        grade.period_from,
        grade.period_to,
      ],
      gcTime: 0,
      queryFn: ({ signal }) =>
        studentPages<GradeRead>(
          `${path}/grades`,
          {
            student_id: grade.student_id,
            group_id: grade.group_id,
            subject_id: grade.subject_id,
            period_from: grade.period_from,
            period_to: grade.period_to,
            status: "published",
          },
          signal,
        ),
    }),
  drafts: (student: string) =>
    queryOptions({
      queryKey: ["grading", "classification-drafts", student],
      gcTime: 0,
      queryFn: ({ signal }) =>
        studentPages<ClassificationDraftRead>(
          `${path}/classification-drafts`,
          { student_id: student },
          signal,
        ),
    }),
  reviews: (student: string, year: string) =>
    queryOptions({
      queryKey: ["grading", "classification-reviews", student, year],
      enabled: !!year,
      gcTime: 0,
      queryFn: ({ signal }) =>
        studentPages<ClassificationReviewDraftRead>(
          `${path}/classification-review-drafts`,
          { student_id: student, school_year_id: year },
          signal,
        ),
    }),
  adjustments: (student: string, enabled: boolean) =>
    queryOptions({
      queryKey: ["grading", "adjustments", student],
      enabled,
      gcTime: 0,
      queryFn: ({ signal }) =>
        studentPages<AdjustmentRead>(`${path}/adjustments`, { student_id: student }, signal),
    }),
  teachingAdjustments: (grade: GradeRead, enabled: boolean) =>
    queryOptions({
      queryKey: [
        "grading",
        "teaching-adjustments",
        grade.student_id,
        grade.group_id,
        grade.subject_id,
        grade.graded_on,
      ],
      enabled,
      gcTime: 0,
      queryFn: ({ signal }) =>
        pages<TeachingAdjustment>(
          `${path}/adjustments/for-teaching`,
          {
            student_id: grade.student_id,
            group_id: grade.group_id,
            subject_id: grade.subject_id,
            on_date: grade.graded_on,
          },
          signal,
        ),
    }),
  coverage: (assessment: {
    group_id: string;
    subject_id: string;
    period_from: string;
    period_to: string;
  }) =>
    queryOptions({
      queryKey: [
        "grading",
        "assessment-coverage",
        assessment.group_id,
        assessment.subject_id,
        assessment.period_from,
        assessment.period_to,
      ],
      gcTime: 0,
      queryFn: ({ signal }) =>
        pages<AssessmentCoverage>(
          `${path}/management/assessment-coverage`,
          {
            group_id: assessment.group_id,
            subject_id: assessment.subject_id,
            period_from: assessment.period_from,
            period_to: assessment.period_to,
          },
          signal,
        ),
    }),
};

export function useAcademicActions() {
  const { send } = useCommandSender("grading", path);
  return {
    draft: (body: Omit<CreateClassificationDraft, "command_id">) =>
      send<ClassificationDraftRead>("/classification-drafts", body),
    review: (body: Omit<ClassificationReviewDraftCreate, "command_id">) =>
      send<ClassificationReviewDraftRead>("/classification-review-drafts", body),
    adjustment: (body: Omit<AdjustmentCreate, "command_id">) =>
      send<AdjustmentRead>("/adjustments", body),
    revoke: (id: string, body: Omit<RevokeAdjustment, "command_id">) =>
      send<AdjustmentRead>(`/adjustments/${id}/revoke`, body),
  };
}
