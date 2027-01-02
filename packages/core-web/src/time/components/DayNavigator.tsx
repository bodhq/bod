import { useTranslation } from "../../i18n/runtime";
import { DatePicker } from "../../ui/forms/DatePicker";
import { addDays } from "../school";
import { PeriodNavigator } from "./PeriodNavigator";

// pro okamzitou zmenu dne nebo tydne v prehledu. pro formular pouzij DatePicker.
// zkratky uvadej jen tam, kde je registruje nadrazena obrazovka.
export function DayNavigator({
  value,
  onChange,
  selection = "day",
  onStep,
  shortcuts = false,
}: {
  value: string;
  onChange: (day: string) => void;
  selection?: "day" | "week";
  onStep?: (direction: -1 | 1) => void;
  shortcuts?: boolean;
}) {
  const { t } = useTranslation();
  const daily = selection === "day";
  const before = t(daily ? "time.previousDay" : "time.previousWeek");
  const after = t(daily ? "time.nextDay" : "time.nextWeek");
  const step = (direction: -1 | 1) => {
    if (onStep) onStep(direction);
    else onChange(addDays(value, direction * (daily ? 1 : 7)));
  };
  return (
    <PeriodNavigator before={before} after={after} step={step} shortcuts={shortcuts}>
      <DatePicker
        selection={selection}
        showWeekday={daily}
        navigation
        todayShortcut={shortcuts ? "Alt+T" : undefined}
        required
        value={value}
        onChange={onChange}
      />
    </PeriodNavigator>
  );
}
