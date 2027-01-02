import type { Row } from "@bod/core";

import { DetailList, SupportingText, useTranslation } from "@bod/core";

import { clockMinutes } from "../../../grid/bell-schedule";
import { PreparationAxis } from "../../components/PreparationAxis";

export function BellDay({
  slots,
  compact = false,
  summaryOnly = false,
}: {
  slots: Row[];
  compact?: boolean;
  summaryOnly?: boolean;
}) {
  const { t } = useTranslation("timetable");
  const first = slots[0];
  const last = slots.at(-1);
  if (!first || !last)
    return (
      <SupportingText as={compact ? "span" : "p"}>
        {t("copy.theBellScheduleIsNotSetUp")}
      </SupportingText>
    );
  const periods = slots.map((slot, index) => {
    const start = clockMinutes(String(slot.start_time));
    const end = clockMinutes(String(slot.end_time));
    const previous = slots[index - 1];
    return {
      position: String(slot.position),
      duration: end - start,
      gap: previous ? start - clockMinutes(String(previous.end_time)) : 0,
    };
  });
  if (periods.some((item) => item.duration <= 0 || item.gap < 0))
    return (
      <SupportingText as={compact ? "span" : "p"} tone="warning">
        {t("bells.order")}
      </SupportingText>
    );
  const from = String(first.start_time).slice(0, 5);
  const to = String(last.end_time).slice(0, 5);
  if (compact)
    return (
      <SupportingText as="span">
        {t("copy.daySummary", { count: slots.length, from, to })}
      </SupportingText>
    );
  const axis = (
    <PreparationAxis
      label={t("bells.lessons")}
      items={slots.map((slot) => ({
        id: String(slot.id ?? slot.position),
        position: Number(slot.position),
        caption: (
          <>
            <b>{String(slot.start_time).slice(0, 5)}</b>–{String(slot.end_time).slice(0, 5)}
          </>
        ),
      }))}
    />
  );
  return (
    <div className="ui-stack" data-compact>
      <DetailList
        layout="columns"
        items={[
          {
            key: "day",
            kind: "time",
            label: t("copy.theSchoolDay"),
            value: t("review.timeRange", { from, to }),
          },
          {
            key: "lessons",
            label: t("bells.teachingTime"),
            value: t("bells.minutes", { count: periods.reduce((sum, p) => sum + p.duration, 0) }),
          },
          {
            key: "breaks",
            label: t("bells.breakTime"),
            value: t("bells.minutes", { count: periods.reduce((sum, p) => sum + p.gap, 0) }),
          },
        ]}
      />
      {!summaryOnly && axis}
    </div>
  );
}
