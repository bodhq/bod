import type { ReactNode, RefObject } from "react";
import type { TimetablePeriod } from "./TimetableGrid";

import { NavigationButton, Skeleton, Tooltip, useTranslation } from "@bod/core";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { moveGridFocus } from "../grid-interaction";
import { useWeekViewport, type WeekPosition } from "../hooks/useWeekViewport";
import { PeriodAxis } from "./PeriodAxis";

// posun a zmena dostupnych sipek prekresli pouze ram tabulky, telo predava rodic
export function WeekViewport({
  workspace,
  label,
  corner,
  compact,
  pending,
  periods,
  position,
  clock,
  gap,
  children,
}: {
  workspace: boolean;
  label: string;
  corner?: string;
  compact: boolean;
  pending: boolean;
  periods: TimetablePeriod[];
  position: RefObject<WeekPosition | null>;
  clock: ReactNode;
  gap: (index: number) => string | undefined;
  children: ReactNode;
}) {
  const { t } = useTranslation("timetable");
  const week = useWeekViewport(position, pending);
  return (
    <section
      aria-busy={pending}
      data-skeleton-group={pending || undefined}
      className="timetable-week"
      ref={week.viewport}
      tabIndex={week.edges.earlier || week.edges.later ? 0 : undefined}
      data-drag-scroll={compact || undefined}
      aria-label={label}
      onKeyDown={moveGridFocus}
    >
      <table className="timetable-grid">
        <caption className="sr-only">{label}</caption>
        <colgroup>
          <col className="timetable-day-column" />
          {periods.map((period) => (
            <col key={period.id} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              {week.edges.earlier || week.edges.later ? (
                <>
                  {corner && <span>{corner}</span>}
                  <div className="timetable-scroll-actions">
                    <NavigationButton
                      aria-label={t("board.previousPeriods")}
                      title={t("board.previousPeriods")}
                      aria-disabled={!week.edges.earlier}
                      onClick={() => week.edges.earlier && week.shift(-1)}
                    >
                      <ChevronLeft size={18} />
                    </NavigationButton>
                    <NavigationButton
                      aria-label={t("board.nextPeriods")}
                      title={t("board.nextPeriods")}
                      aria-disabled={!week.edges.later}
                      onClick={() => week.edges.later && week.shift(1)}
                    >
                      <ChevronRight size={18} />
                    </NavigationButton>
                  </div>
                </>
              ) : (
                (corner ?? t("copy.day"))
              )}
              {clock}
            </th>
            {periods.map((period, index) => (
              <Tooltip key={period.id} label={gap(index)}>
                <th scope="col">
                  {(workspace || compact) && period.start ? (
                    <PeriodAxis position={period.position}>
                      <b>{period.start}</b>–{period.end}
                    </PeriodAxis>
                  ) : (
                    <>
                      {(!period.start || period.position != null) && (
                        <strong>
                          {!period.start ? <Skeleton grouped /> : `${period.position}.`}
                        </strong>
                      )}
                      <span>
                        {!period.start ? (
                          <Skeleton grouped />
                        ) : (
                          <>
                            {period.start}–{period.end}
                          </>
                        )}
                      </span>
                    </>
                  )}
                </th>
              </Tooltip>
            ))}
          </tr>
        </thead>
        {children}
      </table>
    </section>
  );
}
