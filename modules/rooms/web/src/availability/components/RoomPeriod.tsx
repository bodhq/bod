import type { RoomBookingProps } from "../../public";

import {
  DateTimeRangePicker,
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
  return useExtension("rooms.booking") ?? WithoutBooking;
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

// pro casovy interval hledani volne mistnosti, pro ulozeni rezervace pouzij formular.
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
      <DateTimeRangePicker
        required
        value={{ from: v.starts, to: v.ends }}
        onChange={({ from: starts, to: ends }) => set({ ...v, starts, ends })}
      />
    </>
  );
}
