import type {
  AssessmentCreate,
  AssessmentDraftUpdate,
  AssessmentRead,
  BatchGradeEntry,
  BatchGradePreview,
  BatchOutcomeEntry,
  BatchOutcomePreview,
  BatchPublishPreview,
  GradebookRead,
  OutcomePublicationPreview,
  OutcomeRead,
  PublishedOutcomeRead,
  SetOutcome,
} from "@bod/api-client";

import {
  zGradebookApiV1GradingGradebookGetQuery,
  zListingApiV1GradingAssessmentsGetQuery,
} from "@bod/api-client/zod.gen";
import {
  collectPages,
  i18n,
  request,
  useCollectionSeries,
  useDomainCommand,
  usePageSeries,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export const assessmentPath = "/api/v1/grading/assessments";
export const useAssessments = () => useCollectionSeries<AssessmentRead>("grading", assessmentPath);

export const useOutcomes = (id: string, staff: boolean) =>
  useQuery({
    queryKey: ["grading", "assessment-outcomes", id],
    enabled: staff,
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<OutcomeRead[]>("GET", `${assessmentPath}/${id}/outcomes`, {
            signal,
            query: { offset, limit },
          }),
        signal,
      ),
  });

export const usePublishedOutcomes = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ["grading", "published-outcomes", id],
    enabled,
    queryFn: ({ signal }) =>
      request<PublishedOutcomeRead[]>("GET", `${assessmentPath}/${id}/published-outcomes`, {
        signal,
      }),
  });

const rosterQuery = zGradebookApiV1GradingGradebookGetQuery.shape;
const studentPageSize = rosterQuery.student_limit.parse(undefined);
const assessmentPageSize = zListingApiV1GradingAssessmentsGetQuery.shape.limit.parse(undefined);

export function useAssessmentRoster(assessment: AssessmentRead, enabled: boolean) {
  return usePageSeries(
    (offset) => ({
      queryKey: ["grading", "assessment-roster", assessment.id, assessment.revision, offset],
      enabled,
      queryFn: async ({ signal }) => {
        const query = {
          group_id: assessment.group_id,
          subject_id: assessment.subject_id,
          period_from: assessment.period_from,
          period_to: assessment.period_to,
          roster_on: assessment.graded_on,
          student_offset: offset,
          student_limit: studentPageSize,
        };
        const first = await request<GradebookRead>("GET", "/api/v1/grading/gradebook", {
          signal,
          query,
        });
        let page = first;
        let gradeOffset = 0;
        const students = first.students.map((student) => ({
          ...student,
          grades: [...student.grades],
        }));
        while (page.grades_truncated) {
          // Never advance beyond a page the server actually returned.
          if (
            page.grade_offset !== gradeOffset ||
            !Number.isSafeInteger(page.grade_limit) ||
            page.grade_limit < 1
          )
            throw new Error(i18n.t("grading:previewChanged"));
          gradeOffset += page.grade_limit;
          page = await request<GradebookRead>("GET", "/api/v1/grading/gradebook", {
            signal,
            query: { ...query, grade_offset: gradeOffset },
          });
          const byStudent = new Map(page.students.map((row) => [row.student_id, row.grades]));
          if (page.grade_offset !== gradeOffset || byStudent.size !== students.length)
            throw new Error(i18n.t("grading:previewChanged"));
          for (const student of students) {
            const grades = byStudent.get(student.student_id);
            if (!grades) throw new Error(i18n.t("grading:previewChanged"));
            const seen = new Set(student.grades.map((grade) => grade.id));
            for (const grade of grades) {
              if (!seen.has(grade.id)) student.grades.push(grade);
              seen.add(grade.id);
            }
          }
        }
        return { ...first, students, grades_truncated: false };
      },
    }),
    {
      size: studentPageSize,
      count: (p) => p.students.length,
      total: (p) => p.student_total,
      merge: (pages) => ({ ...pages[0], students: pages.flatMap((p) => p.students) }),
    },
  );
}

export function useAssessmentActions() {
  const command = useDomainCommand("grading");
  return {
    ...command,
    create: (body: Omit<AssessmentCreate, "command_id">) =>
      command.mutateAsync({ path: assessmentPath, body }) as Promise<AssessmentRead>,
    update: (id: string, body: Omit<AssessmentDraftUpdate, "command_id">) =>
      command.mutateAsync({
        method: "PUT",
        path: `${assessmentPath}/${id}/draft`,
        body,
      }) as Promise<AssessmentRead>,
    publish: (assessment: AssessmentRead) =>
      command.mutateAsync({
        path: `${assessmentPath}/${assessment.id}/publish`,
        body: { expected_revision: assessment.revision },
      }),
    outcome: (id: string, body: Omit<SetOutcome, "command_id">) =>
      command.mutateAsync({ path: `${assessmentPath}/${id}/outcomes`, body }),
    publishOutcome: (assessmentId: string, outcome: OutcomeRead) =>
      command.mutateAsync({
        path: `${assessmentPath}/${assessmentId}/outcomes/${outcome.student_id}/publish`,
        body: { expected_revision: outcome.revision },
      }),
  };
}

export type BatchRequest =
  | { kind: "grades"; entries: BatchGradeEntry[] }
  | { kind: "outcomes"; entries: BatchOutcomeEntry[]; reason: string }
  | { kind: "publish-grades"; gradeIds: string[] }
  | { kind: "publish-outcomes"; outcomeIds: string[] };

export const batchPaths = {
  grades: ["batch-preview", "batch-drafts"],
  outcomes: ["batch-outcomes-preview", "batch-outcomes"],
  "publish-grades": ["batch-publish-preview", "batch-publish"],
  "publish-outcomes": ["batch-outcomes-publish-preview", "batch-outcomes-publish"],
} as const;

export type BatchPreview =
  | BatchGradePreview
  | BatchOutcomePreview
  | BatchPublishPreview
  | OutcomePublicationPreview;

export const batchBody = (batch: BatchRequest) =>
  batch.kind === "grades" || batch.kind === "outcomes"
    ? { entries: batch.entries }
    : batch.kind === "publish-grades"
      ? { grade_ids: batch.gradeIds }
      : { outcome_ids: batch.outcomeIds };

export function useAssessment(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["grading", "assessment", id],
    enabled,
    queryFn: async ({ signal }) => {
      for (let offset = 0; ; offset += assessmentPageSize) {
        const page = await request<AssessmentRead[]>("GET", assessmentPath, {
          signal,
          query: { offset, limit: assessmentPageSize },
        });
        const found = page.find((row) => row.id === id);
        if (found) return found;
        if (page.length < assessmentPageSize) return null;
      }
    },
  });
}
