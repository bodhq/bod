import {
  addDays,
  DateText,
  ErrorState,
  Panel,
  PanelHeader,
  RecordRow,
  usePermissions,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { extraApi } from "../api";

export function PublishedExtraLessons({ from, studentId }: { from: string; studentId: string }) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const query = useQuery({
    queryKey: [...workspaceKey, "extra-lessons", from, studentId],
    queryFn: ({ signal }) => extraApi.published(from, addDays(from, 7), studentId, signal),
  });
  if (!query.isError && !query.data?.length) return null;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t(
          can("timetable.edit") || can("timetable.substitute")
            ? "extra.publishedAll"
            : "extra.published",
        )}
      />
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <ul className="ui-plain-list">
          {query.data?.map((row) => (
            <RecordRow key={row.id} title={row.subject_name}>
              <p>
                {row.group_name}
                {", "}
                {row.teacher_name}
                {row.room_name ? `, ${row.room_name}` : ""}
              </p>
              <p>
                <DateText value={row.starts_at} includeTime />
                {" – "}
                <DateText value={row.ends_at} includeTime />
              </p>
              {row.status === "cancelled" && <p>{t("extra.cancelled")}</p>}
              {!!row.unresolved_reasons?.length && <p>{t("copy.substitutionRequired")}</p>}
            </RecordRow>
          ))}
        </ul>
      )}
    </Panel>
  );
}
