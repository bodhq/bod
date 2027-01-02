import type { GradeRead } from "@bod/api-client";
import type { ReactNode } from "react";

import { gradesApiV1GradingGradesGet } from "@bod/api-client/sdk.gen";
import { zGradesApiV1GradingGradesGetQuery as gradesQuery } from "@bod/api-client/zod.gen";
import {
  apiClient,
  apiData,
  dateLabel,
  maxPageSize,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { GradeWeightValue } from "../../assessments/components/GradeWeight";

export function gradeSummary(row: GradeRead) {
  return {
    subject_name: row.subject_name,
    assessment_title: row.assessment_title,
    value: row.value,
    weight: row.weight,
    graded_on: row.graded_on,
    scale_values: row.scale_values,
  };
}

// pro souhrn hodnoceni, pro jednotlive znamky pouzij GradeDetail.
export function GradeSummary({
  grade,
  context,
}: {
  grade: ReturnType<typeof gradeSummary>;
  context?: string;
}) {
  const { t } = useTranslation("grading");
  return (
    <span className="grading-reference">
      <strong className="grading-reference-value">{grade.value}</strong>
      <span className="grading-reference-copy">
        <small>
          {grade.subject_name && `${grade.subject_name}, `}
          <time dateTime={grade.graded_on}>{dateLabel(grade.graded_on)}</time>
        </small>
        <strong>{grade.assessment_title || t("pageTitle")}</strong>
        {context && <small>{context}</small>}
      </span>
      <GradeWeightValue
        weight={grade.weight}
        unmapped={grade.scale_values?.[grade.value] == null}
      />
    </span>
  );
}

export function GradeReferencePreview({
  sourceId,
  children,
}: {
  sourceId: string;
  children: ReactNode;
}) {
  const can = usePermissions();
  const user = useAuthUser();
  const allowed = !!user && ["grading.read", "grading.write", "grading.manage"].some(can);
  // jeden sdileny dotaz pro vsechny nahledy, starsi znamky otevre odkaz na detail
  const query = useQuery({
    queryKey: ["grading", "recent-published", user?.id, user?.active_role, user?.active_context],
    enabled: allowed,
    staleTime: 30000,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const grades = apiData(
        await gradesApiV1GradingGradesGet({
          client: apiClient,
          signal,
          query: { status: "published", limit: maxPageSize(gradesQuery), offset: 0 },
        }),
      );
      return new Map(
        grades
          .filter((row) => row.status === "published" && row.published_at)
          .map((row) => [row.id, gradeSummary(row)]),
      );
    },
  });
  const grade = allowed && !query.error && query.data?.get(sourceId);
  return grade ? <GradeSummary grade={grade} /> : children;
}
