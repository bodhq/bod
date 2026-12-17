import {
  dateLabel,
  ErrorState,
  LoadingState,
  type RecordSourceChoiceProps,
  RecordSourceSelect,
  useAuthUser,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useQuery } from "@tanstack/react-query";

import { useClassbookChildren } from "../../workspace/hooks/useClassbookChildren";
import { classbookQueries } from "../../workspace/queries";

export function ExcuseReferenceChoice(props: RecordSourceChoiceProps) {
  const user = useAuthUser();
  const personal = ["student", "parent"].includes(schoolRole(user) ?? "");
  const { children } = useClassbookChildren();
  const own = useQuery({ ...classbookQueries.myExcuses(), enabled: personal });
  const received = useQuery({ ...classbookQueries.inbox(), enabled: !personal });
  const query = personal ? own : received;
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  return (
    <RecordSourceSelect
      {...props}
      options={(query.data ?? []).map((row) => {
        const name =
          "student_name" in row
            ? row.student_name
            : children.data?.find((child) => child.student_id === row.student_id)?.name;
        return {
          sourceId: row.id,
          title: typeof name === "string" && name ? name : props.label,
          description: dateLabel(row.created_at, true),
          status: row.status,
        };
      })}
    />
  );
}
