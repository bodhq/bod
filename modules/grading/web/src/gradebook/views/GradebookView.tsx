import {
  EmptyState,
  ErrorState,
  LoadingState,
  ModuleLayout,
  NavigationButton,
  Panel,
  usePermissions,
  useQueryValue,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { type ReactNode, useState } from "react";

import { AssignmentSourceContext } from "../../assignment-links/components/AssignmentSourceContext";
import { GradeDetail } from "../components/GradeDetail";
import { useGradebook } from "../hooks/useGradebook";
import { FamilyGrades } from "./FamilyGrades";
import { TeacherBook } from "./TeacherBook";

export function GradebookView({ navigation }: { navigation?: ReactNode }) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const staff = can("grading.write") || can("grading.manage");
  const { query } = useGradebook();
  const [search, setSearch] = useState("");
  const [selected, select] = useQueryValue("grade");
  const [tools] = useQueryValue("gradeTools");
  const names = useReferenceNames(["users", "subjects", "teaching_groups"]);
  const grades = [...(query.data ?? [])].sort(
    (a, b) => b.graded_on.localeCompare(a.graded_on) || b.created_at.localeCompare(a.created_at),
  );
  const current = grades.find((g) => g.id === selected);
  function close() {
    select("", { gradeTools: "" });
  }
  return (
    <ModuleLayout title={t("pageTitle")} navigation={navigation} contentKey={selected + tools}>
      <AssignmentSourceContext grade={current} />
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.isPending ? (
        <Panel>
          <LoadingState layout="list" />
        </Panel>
      ) : selected ? (
        current ? (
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
              action={
                <NavigationButton size="default" onClick={close}>
                  {t("backToBook")}
                </NavigationButton>
              }
            />
          </Panel>
        )
      ) : staff ? (
        <TeacherBook grades={grades} search={search} setSearch={setSearch} />
      ) : (
        <FamilyGrades grades={grades} />
      )}
    </ModuleLayout>
  );
}
