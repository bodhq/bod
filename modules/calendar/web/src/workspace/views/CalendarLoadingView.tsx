import { RecordRow } from "@bod/core";

import { CalendarProgram } from "../components/CalendarProgram";
import { useCalendarPeriod } from "../hooks/useCalendarPeriod";

export function CalendarLoadingView() {
  const period = useCalendarPeriod();
  return (
    <CalendarProgram period={period} entries={[]}>
      <ul className="ui-plain-list">
        <RecordRow pending />
        <RecordRow pending />
        <RecordRow pending />
      </ul>
    </CalendarProgram>
  );
}
