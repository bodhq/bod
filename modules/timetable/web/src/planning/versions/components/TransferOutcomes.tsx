import type { ReplacedLesson, VersionOverview } from "@bod/api-client";
import type { transferOutcomes } from "../transfers";

import { DetailList, DisclosureSummary, MoreRows, useTranslation } from "@bod/core";
import { useState } from "react";

export function TransferOutcomes({
  overview,
  outcomes,
}: {
  overview: VersionOverview;
  outcomes: NonNullable<ReturnType<typeof transferOutcomes>>;
}) {
  const { t, i18n } = useTranslation("timetable");
  const [offset, setOffset] = useState(0);
  const size = 10;
  const day = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    timeZone: overview.plan.timezone,
    dateStyle: "short",
  });
  const time = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    timeZone: overview.plan.timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
  function term(row: ReplacedLesson) {
    const teacher = overview.assignments.find((item) => item.teacher_id === row.teacher_id);
    const room = overview.entries.find((item) => item.room_id === row.room_id);
    const duration = [row.starts_at, row.ends_at]
      .map((value) => time.format(new Date(value)))
      .join("–");
    return [
      day.format(new Date(row.starts_at)),
      duration,
      teacher?.teacher_name ?? t("replacement.unknownTeacher"),
      row.room_id
        ? room?.room_code || room?.room_name || t("replacement.unknownRoom")
        : t("board.noRoom"),
      row.change_type === "modified"
        ? t("replacement.changed")
        : row.change_type === "cancelled"
          ? t("detail.cancelled")
          : null,
    ]
      .filter(Boolean)
      .join(", ");
  }
  if (!outcomes.pairs.length) return null;
  return (
    <details>
      <DisclosureSummary>
        {t("replacement.outcome", { count: outcomes.pairs.length })}
      </DisclosureSummary>
      <div className="ui-stack">
        {outcomes.pairs.slice(0, offset + size).map(({ id, before, after }) => {
          const subject = overview.assignments.find(
            (item) => item.group_id === after.group_id && item.subject_id === after.subject_id,
          );
          return (
            <div key={id}>
              {subject && <strong>{[subject.subject_name, subject.group_name].join(", ")}</strong>}
              <DetailList
                items={[
                  { key: "old", label: t("replacement.previous"), value: term(before) },
                  { key: "new", label: t("replacement.result"), value: term(after) },
                ]}
              />
            </div>
          );
        })}
        <MoreRows
          offset={offset}
          pageSize={size}
          total={outcomes.pairs.length}
          onChange={setOffset}
        />
      </div>
    </details>
  );
}
