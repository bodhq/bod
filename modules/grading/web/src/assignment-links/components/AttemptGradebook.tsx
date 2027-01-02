import type { GradeRead } from "@bod/api-client";

import {
  Badge,
  DateText,
  EmptyState,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { GradeDetail } from "../../gradebook/components/GradeDetail";
import { useGradeIdentity } from "../../gradebook/hooks/useGradeIdentity";

export function AttemptGradebook({ grades }: { grades: GradeRead[] }) {
  const { t } = useTranslation("grading");
  const [selected, select] = useState("");
  const identity = useGradeIdentity();
  const first = grades[0];
  const current = grades.find((grade) => grade.id === selected);
  if (!first) return <EmptyState title={t("noGradesForFilter")} />;
  const { student, group, subject } = identity(first);
  return (
    <Panel stack>
      <PanelHeader title={student} description={[group, subject].join(" · ")} />
      <ul className="ui-plain-list">
        {grades.map((grade) => (
          <RecordRow
            key={grade.id}
            title={grade.assessment_title || subject}
            actions={
              <NavigationButton
                size="default"
                aria-haspopup="dialog"
                onClick={() => select(grade.id)}
              >
                {t("gradeValue", { value: grade.value })}
              </NavigationButton>
            }
          >
            <DateText value={grade.graded_on} /> <Badge kind="status">{t(grade.status)}</Badge>
          </RecordRow>
        ))}
      </ul>
      {current && (
        <GradeDetail
          withinAssessment
          grade={current}
          records={grades}
          identity={identity(current)}
          onClose={() => select("")}
        />
      )}
    </Panel>
  );
}
