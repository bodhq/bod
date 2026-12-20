import type { ExtraPublicRead } from "@bod/api-client/types.gen";

import { DateText, Panel, PanelHeader, RecordRow, usePermissions, useTranslation } from "@bod/core";

export function PublishedExtraLessons({ rows }: { rows: ExtraPublicRead[] }) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  if (!rows.length) return null;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t(
          can("timetable.edit") || can("timetable.substitute")
            ? "extra.publishedAll"
            : "extra.published",
        )}
      />
      <ul className="ui-plain-list">
        {rows.map((row) => (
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
    </Panel>
  );
}
