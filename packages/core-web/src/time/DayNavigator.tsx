import { useTranslation } from "../i18n/runtime";
import { ChoiceGroup } from "../ui/forms/ChoiceGroup";
import { DatePicker } from "../ui/forms/DatePicker";
import { addDays, monday } from "./school";

export function DayNavigator({
  value,
  onChange,
  compact = false,
  week = false,
}: {
  value: string;
  onChange: (day: string) => void;
  compact?: boolean;
  week?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === "en" ? "en-GB" : "cs-CZ";
  return (
    <div className="day-selector">
      <div className="day-navigator" data-compact={compact}>
        <DatePicker
          required
          selection={week ? "week" : "day"}
          label={compact ? undefined : t(week ? "date.week" : "time.day")}
          aria-label={t(week ? "date.week" : "time.day")}
          fieldWidth="standard"
          value={value}
          onChange={onChange}
        />
      </div>
      {week && (
        <ChoiceGroup
          label={t("time.weekDay")}
          layout="scroll"
          value={value}
          onChange={onChange}
          options={Array.from({ length: 7 }, (_, index) => {
            const day = addDays(monday(value), index);
            return {
              value: day,
              content: (
                <span className="day-choice-label">
                  <span>
                    {new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, {
                      timeZone: "Europe/Prague",
                      weekday: "short",
                    })}
                  </span>
                  <span>{Number(day.slice(-2))}.</span>
                </span>
              ),
              label: new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, {
                timeZone: "Europe/Prague",
                weekday: "short",
                day: "numeric",
                month: "numeric",
              }),
            };
          })}
        />
      )}
    </div>
  );
}
