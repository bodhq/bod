import type { Row } from "@bod/core";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import { useTranslation, ValueGroup, ValueText } from "@bod/core";

import { weekdays } from "../../../grid/names";

export function PlacementTerms({
  model,
  rows,
  includeRoom = true,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  rows: Row[];
  includeRoom?: boolean;
}) {
  const { t } = useTranslation("timetable");
  if (!rows.length) return <span>{t("compare.absent")}</span>;
  return (
    <span className="ui-stack">
      {rows.map((row) => {
        const slot = model.slots.find((item) => item.id === row.time_slot_id);
        return (
          <ValueGroup key={String(row.id ?? row.entry_id ?? JSON.stringify(row))}>
            <ValueText>
              {t("studio.lessonTime", {
                day: weekdays()[Number(row.day_of_week) - 1] ?? "?",
                position: slot?.position ?? "?",
              })}
            </ValueText>
            {slot && (
              <ValueText>
                {t("review.timeRange", {
                  from: String(slot.start_time).slice(0, 5),
                  to: String(slot.end_time).slice(0, 5),
                })}
              </ValueText>
            )}
            {includeRoom && (
              <ValueText>
                {row.room_id
                  ? model.name(row.room_id, "rooms", t("studio.room"))
                  : t("studio.noRoom")}
              </ValueText>
            )}
          </ValueGroup>
        );
      })}
    </span>
  );
}
