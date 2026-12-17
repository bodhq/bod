import type { ComponentType } from "react";
import type { RoomBookingProps } from "../../public";

import {
  DateTimePicker,
  localInstant,
  NavigationButton,
  PanelToolbar,
  schoolInstant,
  useExtension,
  useTranslation,
} from "@bod/core";

export type Period = { starts: string; ends: string };

function WithoutBooking({ children }: RoomBookingProps) {
  return children();
}
export function useRoomBooking() {
  return useExtension<ComponentType<RoomBookingProps>>("rooms.booking") ?? WithoutBooking;
}

export function currentPeriod(minutes = 45): Period {
  const now = Date.now();
  return {
    starts: localInstant(new Date(now).toISOString()),
    ends: localInstant(new Date(now + minutes * 60_000).toISOString()),
  };
}

export function roomInterval(v: Period) {
  const starts_at = schoolInstant(v.starts),
    ends_at = schoolInstant(v.ends);
  if (starts_at >= ends_at || Date.parse(ends_at) - Date.parse(starts_at) > 31 * 86400000)
    return null;
  return { starts_at, ends_at };
}

export function RoomPeriod({
  value: v,
  onChange: set,
}: {
  value: Period;
  onChange: (period: Period) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <>
      <PanelToolbar compact>
        {[45, 90].map((minutes) => (
          <NavigationButton
            key={minutes}
            size="default"
            aria-label={t("finder.startNow", { minutes })}
            onClick={() => set(currentPeriod(minutes))}
          >
            {t("finder.startNow", { minutes })}
          </NavigationButton>
        ))}
      </PanelToolbar>
      <div className="ui-form-grid">
        <DateTimePicker
          label={t("finder.starts")}
          value={v.starts}
          required
          onChange={(starts) => set({ ...v, starts })}
        />
        <DateTimePicker
          label={t("finder.ends")}
          value={v.ends}
          required
          onChange={(ends) => set({ ...v, ends })}
        />
      </div>
    </>
  );
}
