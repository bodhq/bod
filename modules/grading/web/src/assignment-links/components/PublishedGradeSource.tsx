import type { GradeRead } from "@bod/api-client";

import {
  DetailSection,
  ErrorState,
  NavigationLink,
  TextContent,
  useExtension,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { attemptGradeQueries } from "../api";
import { assignmentSource, assignmentSourceUrl } from "../navigation";

export function PublishedGradeSource({ grade }: { grade: GradeRead }) {
  const { t } = useTranslation("grading");
  const assignments = useExtension("records.link.school_assignments");
  const can = usePermissions();
  const enabled =
    !!assignments &&
    grade.status === "published" &&
    can("grading.read") &&
    (can("assignments.read") || can("assignments.submit"));
  const link = useQuery({ ...attemptGradeQueries.link(grade.id), enabled });
  if (!enabled) return null;
  if (link.error)
    return (
      <DetailSection title={t("attemptLinks.assignment")}>
        <ErrorState error={link.error} onRetry={() => link.refetch()} />
      </DetailSection>
    );
  const data = link.data;
  if (
    !data ||
    data.grade_id !== grade.id ||
    data.grade_revision !== grade.revision ||
    !data.assignment_title ||
    data.attempt_number == null
  )
    return null;
  const source =
    data.attempts_path && data.assignment_id && data.submission_id
      ? assignmentSource(data.assignment_id, data.submission_id, data.attempt_id)
      : null;
  return (
    <DetailSection title={t("attemptLinks.assignment")}>
      <TextContent>{data.assignment_title}</TextContent>
      {source ? (
        <NavigationLink href={assignmentSourceUrl(source)}>
          {t("attemptLinks.openAttempt", { number: data.attempt_number })}
        </NavigationLink>
      ) : (
        <p>{t("attemptLinks.attempt", { number: data.attempt_number })}</p>
      )}
    </DetailSection>
  );
}
