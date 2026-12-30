import {
  BackButton,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  queryContent,
  usePermissions,
  useQueryValue,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { AssessmentOptions } from "../../assessments/views/AssessmentsView";
import { AssignmentSourceContext } from "../../assignment-links/components/AssignmentSourceContext";
import { GradebookPlaceholder } from "../components/GradebookPlaceholder";
import { GradeDetail } from "../components/GradeDetail";
import { useGradebook } from "../hooks/useGradebook";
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
  const names = useReferenceNames(["users", "subjects", "teaching_groups"]);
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
            identity={{
              student:
                current.student_name ?? names.users?.[current.student_id] ?? t("unknownPerson"),
              group:
                current.group_name ??
                names.teaching_groups?.[current.group_id] ??
                t("unknownGroup"),
              subject:
                current.subject_name ?? names.subjects?.[current.subject_id] ?? t("unknownSubject"),
              teacher: current.teacher_name ?? names.users?.[current.created_by],
            }}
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
