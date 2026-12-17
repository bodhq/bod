import type { ReactNode } from "react";

import { ChoiceGroup, Panel, PanelHeader, PanelToolbar, Skeleton, useTranslation } from "@bod/core";
import { useLayoutEffect, useState } from "react";

import { clockMinutes } from "../bell-schedule";
import "../grid.css";
import { moveGridFocus, useGridMotion } from "../grid-interaction";
import { useTimetableLayout } from "../hooks/useTimetableLayout";
import { SchoolClock } from "./SchoolClock";

export interface TimetableDay {
  id: string;
  label: string;
  shortLabel?: string;
  detail?: string;
  current?: boolean;
}
export interface TimetablePeriod {
  id: string;
  position?: number;
  start: string;
  end: string;
}
type Controls = (daily: boolean, mode: ReactNode) => ReactNode;

export function TimetableGrid<Period extends TimetablePeriod>({
  label,
  corner,
  actions,
  description,
  pending = false,
  days,
  periods,
  renderCell,
  renderDaySummary,
  toolbar,
  footer,
  compact = false,
  defaultDay = "",
  selectedDay,
  onDayChange,
  view = "week",
  onViewChange,
  workspace = false,
  controls,
  feedback,
  dayOffAction,
  perspective = "",
  dated = false,
}: {
  label: string;
  corner?: string;
  actions?: ReactNode;
  description?: string;
  pending?: boolean;
  days: TimetableDay[];
  periods: Period[];
  renderCell: (day: TimetableDay, period: Period) => ReactNode;
  renderDaySummary?: (day: TimetableDay) => ReactNode;
  toolbar?: ReactNode;
  footer?: ReactNode;
  compact?: boolean;
  defaultDay?: string;
  selectedDay?: string;
  onDayChange?: (day: string) => void;
  view?: "day" | "week";
  onViewChange?: (mode: string) => void;
  workspace?: boolean;
  controls?: Controls;
  feedback?: ReactNode;
  dayOffAction?: ReactNode;
  perspective?: string;
  dated?: boolean;
}) {
  const { t } = useTranslation("timetable");
  const { containerRef, fitsWeek } = useTimetableLayout(
    periods.length,
    compact ? "compact" : "schedule",
  );
  const [chosen, setChosen] = useState(defaultDay);
  const daily = !fitsWeek || view === "day";
  const active =
    days.find((day) => day.id === (selectedDay ?? chosen)) ??
    days.find((day) => day.current) ??
    days[0];
  const activeSummary = active && daily ? renderDaySummary?.(active) : null;
  const agenda = active && daily ? periods.map((period) => renderCell(active, period)) : [];
  const trimDay = workspace && !pending;
  const firstSlot = trimDay ? agenda.findIndex((content) => content != null) : 0;
  const lastSlot = trimDay
    ? agenda.findLastIndex((content) => content != null)
    : periods.length - 1;
  const dayOff = firstSlot < 0;
  const date = (daily ? active : days[0])?.id ?? "";
  const range = (daily ? [date] : days.map((day) => day.id)).join(",");
  const clock =
    dated && !pending ? <SchoolClock root={containerRef} periods={periods} range={range} /> : null;
  useGridMotion(containerRef, date, `${perspective}:${daily}`, pending);
  const Surface = workspace ? "div" : Panel;
  const mode =
    fitsWeek && !compact && onViewChange ? (
      <ChoiceGroup
        variant="filter"
        stretch={false}
        label={t("copy.displayScope")}
        value={view}
        onChange={onViewChange}
        options={[
          { value: "week", label: t("copy.week2") },
          { value: "day", label: t("copy.day") },
        ]}
      />
    ) : null;
  useLayoutEffect(() => {
    const root = containerRef.current;
    const header = root?.querySelector<HTMLElement>(
      workspace ? ".schedule-controls" : ".timetable-board > .ui-panel-toolbar",
    );
    if (!header || !root) return;
    const measure = () => root.style.setProperty("--schedule-bar", `${header.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [containerRef, workspace]);
  const dayLabel = (day: TimetableDay) => [day.label, day.detail].filter(Boolean).join(" ");
  function gap(index: number) {
    const prev = periods[index - 1],
      next = periods[index];
    if (!prev?.end || !next?.start) return;
    const minutes = clockMinutes(next.start) - clockMinutes(prev.end);
    return minutes > 0 ? t("board.nearby", { count: minutes }) : undefined;
  }
  return (
    <div className="timetable-container" ref={containerRef}>
      <Surface
        {...(workspace ? {} : { padded: false })}
        className="timetable-board"
        data-workspace={workspace || undefined}
        data-compact={compact || undefined}
        data-view={daily ? "day" : "week"}
      >
        {workspace ? (
          <div className="schedule-controls">
            {controls ? controls(daily, mode) : <Skeleton variant="title" />}
          </div>
        ) : (
          <PanelToolbar compact={compact}>
            <div className="ui-stack gap-3 w-full">
              {compact && !description ? (
                actions
              ) : (
                <PanelHeader title={label} description={description} actions={actions} />
              )}
              {(toolbar || mode) && (
                <fieldset
                  className="timetable-toolbar"
                  aria-label={t("copy.viewAndFilters", { value0: label })}
                >
                  {toolbar}
                  {mode}
                </fieldset>
              )}
            </div>
          </PanelToolbar>
        )}
        <span className="sr-only" role="status">
          {pending ? t("copy.loadingTimetable") : label}
        </span>
        {feedback}
        {periods.length > 0 &&
          (!daily ? (
            <section
              aria-busy={pending}
              data-skeleton-group={pending || undefined}
              className="timetable-desktop"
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
                      {corner ?? t("copy.day")}
                      {clock}
                    </th>
                    {periods.map((period, index) => (
                      <th key={period.id} scope="col" title={gap(index)}>
                        {(pending || period.position != null) && (
                          <strong>{pending ? <Skeleton /> : `${period.position}.`}</strong>
                        )}
                        <span>
                          {pending ? (
                            <Skeleton />
                          ) : (
                            <>
                              {period.start}–{period.end}
                            </>
                          )}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {days.map((day) => {
                    const cells = periods.map((period) => renderCell(day, period));
                    const empty = workspace && !pending && cells.every((cell) => cell == null);
                    return (
                      <tr key={day.id} style={{ height: `${100 / days.length}%` }}>
                        <th scope="row" data-school-day={day.id} aria-label={dayLabel(day)}>
                          <strong title={day.label}>
                            <span>{day.shortLabel ?? day.label}</span>
                            {dated && <span className="timetable-today">{t("copy.today")}</span>}
                          </strong>
                          {day.detail && <span>{day.detail}</span>}
                          {renderDaySummary?.(day)}
                        </th>
                        {empty ? (
                          <td colSpan={periods.length} className="timetable-day-off">
                            {t("copy.noTeaching")}
                          </td>
                        ) : (
                          periods.map((period, index) => (
                            <td
                              key={period.id}
                              data-empty={cells[index] == null || undefined}
                              data-slot={`${day.id}:${period.id}`}
                              data-school-day={day.id}
                              data-period={period.id}
                            >
                              <div className="timetable-cell-content">
                                {cells[index] ?? (
                                  <span className="timetable-empty">
                                    <span className={workspace ? "sr-only" : undefined}>
                                      {t("copy.noTeaching")}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </td>
                          ))
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          ) : (
            <div
              className="timetable-mobile"
              aria-busy={pending}
              data-skeleton-group={pending || undefined}
            >
              <nav className="timetable-day-picker" aria-label={t("copy.day2", { value0: label })}>
                <ChoiceGroup
                  variant="filter"
                  layout="wrap"
                  label={t("copy.timetableDay")}
                  value={active?.id ?? ""}
                  onChange={onDayChange ?? setChosen}
                  options={days.map((day) => ({
                    value: day.id,
                    label: dayLabel(day),
                    content: (
                      <span className="timetable-day-option">
                        <span>{day.shortLabel ?? day.label.slice(0, 2)}</span>
                        {day.detail && <span>{day.detail}</span>}
                      </span>
                    ),
                  }))}
                />
              </nav>
              {activeSummary &&
                (workspace ? (
                  <div className="schedule-lunch">{activeSummary}</div>
                ) : (
                  <PanelToolbar>{activeSummary}</PanelToolbar>
                ))}
              {dayOff && !feedback && (
                <div className="schedule-empty">
                  <p role="status">{t("board.dayOff")}</p>
                  {dayOffAction}
                </div>
              )}
              {active && !dayOff && (
                <ol
                  className="timetable-agenda"
                  onKeyDown={moveGridFocus}
                  aria-label={t("copy.label4", { value0: label, value1: active.label })}
                >
                  {periods.map((period, index) => {
                    if (index < firstSlot || index > lastSlot) return null;
                    const content = agenda[index];
                    return (
                      <li
                        key={period.id}
                        data-empty={content == null || undefined}
                        data-school-day={active.id}
                        data-period={period.id}
                        data-slot={`${active.id}:${period.id}`}
                      >
                        <div className="timetable-agenda-time" title={gap(index)}>
                          {pending ? (
                            <strong>
                              <Skeleton />
                            </strong>
                          ) : period.position != null ? (
                            <strong>{t("copy.period4", { value0: period.position })}</strong>
                          ) : null}
                          <span className="timetable-agenda-time-range">
                            <time>{period.start}</time>
                            <span aria-hidden="true">{"–"}</span>
                            <time>{period.end}</time>
                          </span>
                          {dated && <span className="timetable-today">{t("copy.now")}</span>}
                        </div>
                        <div className="timetable-agenda-cell">
                          {content ?? (
                            <span className="timetable-empty">{t("copy.freePeriod")}</span>
                          )}
                          {dated && (
                            <progress
                              className="timetable-agenda-progress sr-only"
                              max={1}
                              aria-label={t("copy.currentLessonProgress")}
                            />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
              <span className="sr-only">{clock}</span>
            </div>
          ))}
        {footer && <PanelToolbar compact={compact}>{footer}</PanelToolbar>}
      </Surface>
    </div>
  );
}
