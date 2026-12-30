import { addDays, dateLabel, localInstant, today, useTranslation } from "@bod/core";
import { Clock3 } from "lucide-react";

// pro termin ukolu, upravu data proved samostatnym polem.
export function Deadline({ due, overdue = false }: { due: string; overdue?: boolean }) {
  const { t } = useTranslation("assignments");
  const [day, time] = localInstant(due).split("T");
  const now = today();
  return (
    <time className="assignment-deadline" dateTime={due} data-overdue={overdue || undefined}>
      <span className="sr-only">{t("due")} </span>
      <strong>
        {day === now
          ? t("board.today")
          : day === addDays(now, 1)
            ? t("board.tomorrow")
            : day
              ? dateLabel(day)
              : dateLabel(due)}
      </strong>
      <span className="assignment-time">
        <Clock3 size={14} aria-hidden="true" />
        {time}
      </span>
    </time>
  );
}
