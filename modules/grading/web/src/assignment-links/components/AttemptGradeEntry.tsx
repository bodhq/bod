import type { GradeRead } from "@bod/api-client";
import type { AttemptGradingProps } from "@bod/assignments";

import {
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  toast,
  today,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { GradeEntry } from "../../gradebook/components/GradeEntry";
import { gradePeriod } from "../../teaching/hooks/useTeachingBook";
import { useTeachingContext } from "../../teaching/hooks/useTeachingContext";
import { useAttemptLinkActions } from "../api";

export function AttemptGradeEntry({
  context,
  grades,
  onClose,
}: {
  context: AttemptGradingProps;
  grades: GradeRead[];
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const [day] = useState(today);
  const { studentId, groupId, subjectId, assignmentTitle, attemptId } = context;
  const teaching = useTeachingContext(day);
  const users = useReferenceNames(["users"]);
  const course = teaching.choices.data?.find(
    (row) => row.group_id === groupId && row.subject_id === subjectId,
  );
  const name =
    course?.students.find((student) => student.id === studentId)?.name ??
    users.users?.[studentId] ??
    grades[0]?.student_name;
  const send = useAttemptLinkActions();
  const link = useMutation({
    mutationFn: (grade: GradeRead) => send(grade, attemptId),
    onSuccess: () => {
      toast.success(t("attemptLinks.saved"));
      onClose();
    },
  });
  return (
    <Panel>
      <PanelHeader title={t("newGrade")} description={assignmentTitle} />
      {link.isPending || link.isSuccess ? (
        <p role="status">{t("attemptLinks.pending")}</p>
      ) : link.isError ? (
        <>
          <p>{t("attemptLinks.partial")}</p>
          <ErrorState error={link.error} onRetry={() => link.mutate(link.variables)} />
          <div className="page-actions">
            <NavigationButton size="default" onClick={onClose}>
              {t("attemptLinks.backToAttempt")}
            </NavigationButton>
          </div>
        </>
      ) : !name && teaching.choices.isLoading ? (
        <LoadingState />
      ) : !name ? (
        <>
          <p>{t("unknownPerson")}</p>
          <div className="page-actions">
            <NavigationButton size="default" onClick={onClose}>
              {t("attemptLinks.backToAttempt")}
            </NavigationButton>
          </div>
        </>
      ) : (
        <GradeEntry
          student={studentId}
          group={groupId}
          subject={subjectId}
          name={name}
          date={day}
          initialPeriod={gradePeriod(grades, day)}
          initialWeight="1"
          saveLabel={t("attemptLinks.saveLink")}
          onSaved={(_advance, _weight, _period, grade) => link.mutate(grade)}
          onClose={onClose}
        />
      )}
    </Panel>
  );
}
