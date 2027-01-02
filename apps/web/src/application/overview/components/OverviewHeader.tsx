import {
  CustomizeButton,
  formatLocale,
  GlassBand,
  GlassClock,
  localInstant,
  PanelHeader,
  standaloneLabel,
  useContainerMatch,
  useOverviewClockMode,
  useSchoolClock,
  useTranslation,
} from "@bod/core";
import { memo, type RefObject, useRef } from "react";

const fitsLabel = (rem: number) => rem * 34;

export function OverviewHeader({
  compact,
  glass,
  trigger,
  editing,
  loading,
  onToggle,
}: {
  compact: boolean;
  glass: boolean;
  trigger: RefObject<HTMLButtonElement | null>;
  editing: boolean;
  loading?: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation("overview");
  const header = useRef<HTMLDivElement>(null);
  const expanded = useContainerMatch(header, fitsLabel, "viewport");
  return (
    <div ref={header} className="overview-masthead" data-compact={compact}>
      {glass && <GlassBand />}
      <SchoolToday compact={compact} />
      <CustomizeButton
        iconOnly={!expanded}
        ref={trigger}
        expanded={editing}
        disabled={loading}
        onClick={onToggle}
      >
        {t(editing ? "settings.done" : "settings.edit")}
      </CustomizeButton>
    </div>
  );
}

// zvoleny den rozvrhu nemeni skolni cas v zahlavi
function SchoolToday({ compact }: { compact: boolean }) {
  const mode = useOverviewClockMode();
  const clock = useSchoolClock(mode === "hidden" ? 15000 : 1000);
  const initial = clock ? "" : localInstant(new Date().toISOString());
  return (
    <div className="overview-today">
      {(mode === "analog" || mode === "digital") && (
        <GlassClock
          mode={mode}
          time={clock?.time ?? initial.slice(11, 16)}
          second={Math.floor((clock?.now ?? Date.now()) / 1000) % 60}
        />
      )}
      <CalendarHeading compact={compact} day={clock?.day ?? initial.slice(0, 10)} />
    </div>
  );
}

// datum se nemeni pri kazdem tiknuti hodin
const CalendarHeading = memo(function CalendarHeading({
  day,
  compact,
}: {
  day: string;
  compact: boolean;
}) {
  const { i18n } = useTranslation("overview");
  const locale = formatLocale(i18n.language);
  const instant = new Date(`${day}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    instant,
  );
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
    instant,
  );
  return (
    <PanelHeader
      variant={compact ? "section" : "page"}
      description={<time dateTime={day}>{date}</time>}
      title={standaloneLabel(weekday, locale)}
    />
  );
});
