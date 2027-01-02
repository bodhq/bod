import type { Row } from "@bod/core";
import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import { useTranslation, ValueGroup, ValueText } from "@bod/core";

import { weekdays } from "../../../grid/names";

// pro mozne terminy hodiny, konflikty uved pres PlacementIssues.
export function PlacementTerms({
  model,
  rows,
  includeRoom = true,
  weeks,
}: {
  model: Pick<ReturnType<typeof useTimetableStudio>, "name" | "slots">;
  weeks?: ReturnType<typeof useTimetableStudio>["weeks"];
  rows: Row[];
  includeRoom?: boolean;
}) {
  const { t } = useTranslation("timetable");
  if (!rows.length) return <span>{t("compare.absent")}</span>;
  return (
    <span className="ui-stack" data-spacing="related">
      {rows.map((row) => {
        const week = weeks?.find((item) => item.id === row.cycle_week_id);
        const slot = model.slots.find((item) => item.id === row.time_slot_id);
        return (
          <ValueGroup key={String(row.id ?? row.entry_id ?? JSON.stringify(row))}>
            {week?.code != null && (
              <ValueText kind="week">{t("loads.week", { code: String(week.code) })}</ValueText>
            )}
            <ValueText kind="date">
              {t("studio.lessonTime", {
                day: weekdays()[Number(row.day_of_week) - 1] ?? "?",
                position: slot?.position ?? "?",
              })}
            </ValueText>
            {slot && (
              <ValueText kind="time">
                {t("review.timeRange", {
                  from: String(slot.start_time).slice(0, 5),
                  to: String(slot.end_time).slice(0, 5),
                })}
              </ValueText>
            )}
            {includeRoom && (
              <ValueText kind="room">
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
