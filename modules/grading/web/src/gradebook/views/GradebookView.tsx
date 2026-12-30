import {
  BackButton,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  queryContent,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { AssessmentOptions } from "../../assessments/views/AssessmentsView";
import { AssignmentSourceContext } from "../../assignment-links/components/AssignmentSourceContext";
import { GradebookPlaceholder } from "../components/GradebookPlaceholder";
import { GradeDetail } from "../components/GradeDetail";
import { useGradebook } from "../hooks/useGradebook";
import { useGradeIdentity } from "../hooks/useGradeIdentity";
import { FamilyGrades } from "./FamilyGrades";
import { TeacherBook } from "./TeacherBook";

export function GradebookView() {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const staff = can("grading.write") || can("grading.manage");
  const { query } = useGradebook();
  const state = queryContent(query);
  const [search, setSearch] = useState("");
  const [assessment, setAssessment] = useQueryValue("assessment");
  const [selected, select] = useQueryValue("grade");
  const identity = useGradeIdentity();
  const grades = [...(query.data ?? [])].sort(
    (a, b) => b.graded_on.localeCompare(a.graded_on) || b.created_at.localeCompare(a.created_at),
  );
  const current = grades.find((g) => g.id === selected);
  function close() {
    select("", { gradeTools: "" });
  }
  return (
    <>
      <AssignmentSourceContext grade={current} />
      {state.status === "error" ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : state.status === "loading" && !staff && !selected ? (
        <FamilyGrades grades={[]} pending />
      ) : state.status === "loading" ? (
        <LoadingState placeholder={<GradebookPlaceholder />} />
      ) : staff ? (
        <TeacherBook grades={grades} search={search} setSearch={setSearch} />
      ) : (
        <FamilyGrades grades={grades} />
      )}
      {state.status === "ready" &&
        selected &&
        (current ? (
          <GradeDetail
            key={current.id}
            grade={current}
            records={grades}
            identity={identity(current)}
            onClose={close}
          />
        ) : (
          <Panel>
            <EmptyState
              title={t("gradeUnavailable")}
              action={<BackButton onClick={close} label={t("backToBook")} />}
            />
          </Panel>
        ))}
      {assessment && <AssessmentOptions id={assessment} onClose={() => setAssessment("")} />}
      {state.status === "ready" && state.refreshError != null && (
        <ErrorState error={state.refreshError} onRetry={query.refetch} />
      )}
    </>
  );
}
