import type { EventRead } from "@bod/api-client";

import { IntervalText, useTranslation } from "@bod/core";

// pro termin udalosti vcetne celodennich udalosti, pro upravu pouzij casova pole.
export function EventTime({ event }: { event: EventRead }) {
  const { t } = useTranslation("calendar");
  return (
    <span className="calendar-time">
      <IntervalText
        start={event.starts_at}
        end={event.ends_at}
        allDayLabel={event.all_day ? t("allDay") : undefined}
      />
    </span>
  );
}
