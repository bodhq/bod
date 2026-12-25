import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { DatePicker } from "../../ui/forms/DatePicker";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { addDays, today } from "../school";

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
    <div className="day-selector">
      <div className="day-navigator">
        <NavigationButton
          aria-label={before}
          title={before}
          aria-keyshortcuts={shortcuts ? "PageUp" : undefined}
          onClick={() => step(-1)}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </NavigationButton>
        <DatePicker
          selection={selection}
          showWeekday={daily}
          navigation
          required
          value={value}
          onChange={onChange}
        />
        <NavigationButton
          aria-label={after}
          title={after}
          aria-keyshortcuts={shortcuts ? "PageDown" : undefined}
          onClick={() => step(1)}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </NavigationButton>
        <NavigationButton
          size="default"
          title={t("time.today")}
          aria-label={t("time.today")}
          aria-keyshortcuts={shortcuts ? "Alt+T" : undefined}
          onClick={() => onChange(today())}
        >
          <CalendarCheck size={18} aria-hidden="true" />
          <span>{t("time.today")}</span>
        </NavigationButton>
      </div>
    </div>
  );
}
