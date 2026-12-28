import type { CalendarEntry } from "../month-entries";

import { DetailSection, dateLabel, SupportingText, useTranslation } from "@bod/core";
import { CalendarCheck, CalendarOff, CalendarPlus } from "lucide-react";

export function MonthAgenda({
  confirmed,
  proposed,
  supported,
  locked,
}: {
  confirmed: CalendarEntry[];
  proposed: CalendarEntry[];
  supported: boolean;
  locked: boolean;
}) {
  const { t } = useTranslation("timetable");
  function list(entries: CalendarEntry[]) {
    return (
      <ul className="ui-stack" data-spacing="related">
        {entries.map(({ from, to, reason, teaching, suggestion }) => {
          const Icon = suggestion ? CalendarPlus : teaching ? CalendarCheck : CalendarOff;
          const state = t(teaching ? "copy.teaching2" : "copy.noTeaching");
          return (
            <li key={from} className="month-entry">
              <Icon size={16} aria-hidden="true" />
              <div>
                <strong>{suggestion ? t(`terms.${suggestion}`) : reason || state}</strong>
                <SupportingText>
                  {dateLabel(from)}
                  {to !== from && ` – ${dateLabel(to)}`}
                  {!suggestion && reason && reason !== state && `, ${state}`}
                </SupportingText>
              </div>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <div className="ui-stack" data-spacing="related">
      <DetailSection title={t("month.saved")}>
        {confirmed.length ? list(confirmed) : <SupportingText>{t("month.empty")}</SupportingText>}
      </DetailSection>
      {proposed.length > 0 ? (
        <DetailSection title={t("month.proposed")}>
          {list(proposed)}
          <SupportingText>{t(locked ? "month.locked" : "month.hint")}</SupportingText>
        </DetailSection>
      ) : (
        !supported && <SupportingText>{t("month.unavailable")}</SupportingText>
      )}
    </div>
  );
}
