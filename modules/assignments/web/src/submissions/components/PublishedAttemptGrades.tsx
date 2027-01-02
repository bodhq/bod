import { Panel, PanelHeader, useTranslation } from "@bod/core";

import { AssignmentGradeButton } from "../../workspace/views/AssignmentGradeButton";

export function PublishedAttemptGrades({ number, ids }: { number: number; ids: string[] }) {
  const { t } = useTranslation("assignments");
  const grades = [...new Set(ids)];
  if (!grades.length) return null;
  return (
    <Panel stack>
      <PanelHeader title={t("attempts.publishedGrades", { number })} />
      <ul className="ui-plain-list">
        {grades.map((id, index) => {
          const label =
            grades.length === 1
              ? t("attempts.openGrade")
              : t("attempts.openGradeAt", { index: index + 1, total: grades.length });
          return (
            <li key={id}>
              <AssignmentGradeButton id={id}>{label}</AssignmentGradeButton>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
