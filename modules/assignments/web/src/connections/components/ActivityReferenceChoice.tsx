import {
  dateLabel,
  type RecordSourceChoiceProps,
  RecordSourceSelect,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { activityQueries } from "../../activities/api";

export function ActivityReferenceChoice(props: RecordSourceChoiceProps) {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const host = can("activities.write") || can("activities.manage");
  const published = useQuery({
    ...activityQueries.catalog(!can("activities.manage"), false, "published"),
    enabled: host,
  });
  const student = useQuery({ ...activityQueries.student(), enabled: !host });
  const query = host ? published : student;
  return (
    <RecordSourceSelect
      {...props}
      query={query}
      options={(query.data ?? []).map((row) => ({
        sourceId: row.id,
        title: row.title,
        description: [
          `${t("author.versionLabel")} ${row.number}`,
          dateLabel(row.due_at, true),
        ].join(", "),
        status: row.status,
      }))}
    />
  );
}
