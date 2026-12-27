import type { EventRead } from "@bod/api-client";

import { DateText, schoolDay, timeLabel, useTranslation } from "@bod/core";

// pro termin udalosti vcetne celodennich udalosti, pro upravu pouzij casova pole.
export function EventTime({ event }: { event: EventRead }) {
  const { t } = useTranslation("calendar");
  const start = schoolDay(event.starts_at);
  const end = schoolDay(
    event.all_day ? new Date(Date.parse(event.ends_at) - 1).toISOString() : event.ends_at,
  );
  return (
    <span className="calendar-time">
      <strong>
        <DateText value={start} />
        {start !== end && (
          <>
            {" – "}
            <DateText value={end} />
          </>
        )}
      </strong>
      <span>
        {event.all_day
          ? t("allDay")
          : `${timeLabel(event.starts_at)} – ${timeLabel(event.ends_at)}`}
      </span>
    </span>
  );
}
