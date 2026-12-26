import {
  BrandHeader,
  formatLocale,
  GlassClock,
  localInstant,
  PanelHeader,
  useOverviewClockMode,
  useSchoolClock,
  useTranslation,
} from "@bod/core";
import { memo, type ReactNode } from "react";

// spolecne zahlavi vsech roli vcetne nacitani, vybrany den rozvrhu ho nemeni.
export function OverviewHeader({
  compact,
  glass,
  children,
}: {
  compact: boolean;
  glass: boolean;
  children: ReactNode;
}) {
  const mode = useOverviewClockMode();
  const clock = useSchoolClock(mode === "hidden" ? 15000 : 1000);
  const initial = clock ? "" : localInstant(new Date().toISOString());
  const time = clock?.time ?? initial.slice(11, 16);
  return (
    <BrandHeader
      inline
      className="overview-welcome"
      compact={compact}
      glass={glass}
      heading={
        <Greeting
          compact={compact}
          hour={Number(time.slice(0, 2))}
          day={clock?.day ?? initial.slice(0, 10)}
        />
      }
      aside={
        (mode === "analog" || mode === "digital") && (
          <GlassClock
            mode={mode}
            time={time}
            second={Math.floor((clock?.now ?? Date.now()) / 1000) % 60}
          />
        )
      }
    >
      {children}
    </BrandHeader>
  );
}

// zmena polohy rucicky nevyzaduje novou sazbu data a pozdravu.
const Greeting = memo(function Greeting({
  hour,
  day,
  compact,
}: {
  hour: number;
  day: string;
  compact: boolean;
}) {
  const { t, i18n } = useTranslation("overview");
  const greeting =
    hour < 5 || hour >= 18
      ? t("welcome.evening")
      : hour < 10
        ? t("welcome.morning")
        : hour < 12
          ? t("welcome.day")
          : t("welcome.afternoon");
  const date = new Intl.DateTimeFormat(formatLocale(i18n.language), {
    dateStyle: "full",
    timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`));
  return (
    <PanelHeader
      variant={compact ? "page" : "intro"}
      description={<time dateTime={day}>{date}</time>}
      title={greeting}
    />
  );
});
