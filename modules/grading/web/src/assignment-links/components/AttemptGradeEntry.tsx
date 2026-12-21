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
  usePermissions,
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
  const can = usePermissions();
  const needsTeaching = teaching.teacher && !can("grading.manage");
  const users = useReferenceNames(["users"]);
  const course = teaching.choices.data?.find(
    (row) => row.group_id === groupId && row.subject_id === subjectId,
  );
  const student = course?.students.find((row) => row.id === studentId);
  const name =
    student?.name ??
    (needsTeaching
      ? undefined
      : (grades.find(
          (row) =>
            row.student_id === studentId &&
            row.group_id === groupId &&
            row.subject_id === subjectId,
        )?.student_name ?? users.users?.[studentId]));
  const missing = !teaching.teacher
    ? "unknownPerson"
    : !course
      ? "attemptLinks.missingCourse"
      : "attemptLinks.missingStudent";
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
      ) : !name && teaching.choices.isFetching ? (
        <LoadingState />
      ) : !name ? (
        <>
          {teaching.choices.error ? (
            <ErrorState error={teaching.choices.error} onRetry={() => teaching.choices.refetch()} />
          ) : (
            <p>{t(missing)}</p>
          )}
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
