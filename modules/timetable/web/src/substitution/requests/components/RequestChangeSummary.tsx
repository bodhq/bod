import type { ChangeRequestRead } from "@bod/api-client/types.gen";

import {
  DateText,
  ErrorState,
  LoadingState,
  timeLabel,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { requestApi } from "../api";

export function RequestChangeSummary({ request }: { request: ChangeRequestRead }) {
  const { t } = useTranslation("timetable");
  const context = useQuery({
    queryKey: [...workspaceKey, "substitution-request-context", request.id, request.status],
    queryFn: ({ signal }) => requestApi.requestContext(request.id, signal),
  });
  if (context.isPending) return <LoadingState />;
  if (context.isError) return <ErrorState error={context.error} onRetry={context.refetch} />;
  return (
    <ul className="ui-plain-list">
      {context.data.before.map((before) => {
        const after = context.data.after.find(
          (item) => item.lesson_occurrence_id === before.lesson_occurrence_id,
        );
        return (
          <li key={before.lesson_occurrence_id} className="ui-stack">
            <p>
              <strong>{before.subject_name}</strong>
              {", "}
              {before.group_name}
            </p>
            <p>
              <DateText value={before.starts_at} />
              {", "}
              {timeLabel(before.starts_at)}
              {"–"}
              {timeLabel(before.ends_at)}
            </p>
            {after && after.change_type !== "cancelled" ? (
              <p>
                {t("requests.move")}
                {": "}
                <DateText value={after.starts_at} />
                {", "}
                {timeLabel(after.starts_at)}
                {"–"}
                {timeLabel(after.ends_at)}
                {", "}
                {after.teacher_name}
                {after.room_name && (
                  <>
                    {", "}
                    {after.room_name}
                  </>
                )}
              </p>
            ) : (
              <p>{t("requests.cancelLesson")}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
