import type { RecordSourceChoiceProps } from "@bod/core";

import {
  dateLabel,
  ErrorState,
  LoadingState,
  RecordSourceSelect,
  useAuthUser,
  usePermissions,
} from "@bod/core";

import { useAssignments } from "../../workflow/hooks/useAssignments";

export function AssignmentReferenceChoice(props: RecordSourceChoiceProps) {
  const can = usePermissions();
  return ["assignments.read", "assignments.write", "assignments.submit", "assignments.manage"].some(
    can,
  ) ? (
    <AssignmentChoices {...props} />
  ) : null;
}

function AssignmentChoices(props: RecordSourceChoiceProps) {
  const user = useAuthUser();
  const query = useAssignments();
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  return (
    <RecordSourceSelect
      {...props}
      options={(query.data ?? []).map((row) => ({
        sourceId: row.id,
        title: row.title,
        description: [row.subject_name, row.group_name, dateLabel(row.due_at, true)]
          .filter(Boolean)
          .join(", "),
        status: row.status,
        isOwner: row.created_by === user?.id,
      }))}
    />
  );
}
