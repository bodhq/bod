import {
  addDays,
  agendaPeriod,
  isSchoolDate,
  monthRange,
  useQueryValue,
  useSchoolDay,
} from "@bod/core";

import { calendarPresets } from "../periods";

export function useCalendarPeriod() {
  const [from, selectFrom] = useQueryValue("from");
  const [to] = useQueryValue("to");
  const { day } = useSchoolDay();
  const [requested, chooseDay] = useQueryValue("eventDay");
  const [month, selectMonth] = useQueryValue("month");
  const monthly = !(
    isSchoolDate(from) &&
    isSchoolDate(to) &&
    to >= from &&
    to <= addDays(from, 364)
  );
  const { range: calendar, selected, start, end } = agendaPeriod(month, requested, day, monthly);
  const showMonth = (date: string, focus = "") =>
    selectMonth(monthRange(date || day).from, { from: "", to: "", eventDay: focus });
  const presets = calendarPresets(day);
  const range = monthly ? { from: day, to: addDays(day, 29) } : { from, to };
  const setRange = (value: typeof range) => {
    selectFrom(value.from, { to: value.to, eventDay: "" });
  };
  const shift = (direction: 1 | -1) => {
    if (monthly) {
      showMonth(addDays(direction === 1 ? calendar.to : calendar.from, direction));
      return;
    }
    const length = (Date.parse(range.to) - Date.parse(range.from)) / 86400000 + 1;
    setRange({
      from: addDays(range.from, direction * length),
      to: addDays(range.to, direction * length),
    });
  };
  return {
    calendar,
    selected,
    start,
    end,
    monthly,
    range,
    showMonth,
    chooseDay,
    presets,
    day,
    setRange,
    shift,
  };
}
