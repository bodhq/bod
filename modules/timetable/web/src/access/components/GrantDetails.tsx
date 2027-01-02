import type { ReadGrantRead } from "@bod/api-client";

import { addDays, DateText, DetailList, useTranslation } from "@bod/core";

export function GrantDetails({
  row,
  identify = false,
}: {
  row: ReadGrantRead;
  identify?: boolean;
}) {
  const { t } = useTranslation("timetable");
  return (
    <DetailList
      layout={identify ? "rows" : "columns"}
      items={[
        ...(identify
          ? [
              {
                key: "recipient",
                kind: "person" as const,
                label: t("access.person"),
                value: row.recipient_name || row.user_id,
              },
              {
                key: "group",
                kind: "group" as const,
                label: t("access.group"),
                value: row.group_name || row.group_id,
              },
            ]
          : []),
        {
          key: "dates",
          kind: "week" as const,
          label: t("access.visibleDates"),
          value: (
            <>
              <DateText value={row.valid_from} />
              {" – "}
              <DateText value={addDays(row.valid_to, -1)} />
            </>
          ),
        },
        {
          key: "validity",
          kind: "date" as const,
          label: t("access.validity"),
          value: (
            <>
              <DateText value={row.starts_at} includeTime />
              {" – "}
              <DateText value={row.ends_at} includeTime />
            </>
          ),
        },
        ...(row.revoked_at
          ? [
              {
                key: "revoked",
                kind: "date" as const,
                label: t("access.revokedAt"),
                value: <DateText value={row.revoked_at} includeTime />,
              },
            ]
          : []),
      ]}
    />
  );
}
