import { TimelineMarker, useTranslation } from "@bod/core";

export function PeriodMarker({ position }: { position?: number | null }) {
  const { t } = useTranslation("timetable");
  return (
    <TimelineMarker className="timetable-period-marker">
      {position != null && (
        <>
          <span className="sr-only">{t("copy.period4", { value0: position })}</span>
          <span aria-hidden="true">{position}</span>
        </>
      )}
    </TimelineMarker>
  );
}
