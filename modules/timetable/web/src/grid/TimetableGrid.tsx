import type { ReactNode } from "react";

import {
  Badge,
  ChoiceGroup,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  PanelToolbar,
  Skeleton,
  useSchoolClock,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import "./grid.css";
import { useTimetableLayout } from "./useTimetableLayout";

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

/** Shared axes, empty cells and narrow-screen presentation for every timetable role. */
export function TimetableGrid<Period extends TimetablePeriod>({
  label,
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
  selectedDay,
  onDayChange,
}: {
  label: string;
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
  selectedDay?: string;
  onDayChange?: (day: string) => void;
}) {
  const { t } = useTranslation();
  const [view, setView] = useState("week");
  const { containerRef, fitsWeek } = useTimetableLayout(periods.length, compact);
  const clock = useSchoolClock();
  const isToday = (day: TimetableDay) => day.id === clock?.day;
  const showingToday = days.some(isToday);
  const currentPeriod =
    showingToday && clock
      ? periods.find((period) => period.start <= clock.time && clock.time < period.end)
      : undefined;
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const progress =
    currentPeriod && clock
      ? Math.max(
          0,
          Math.min(
            1,
            (minutes(clock.time) - minutes(currentPeriod.start)) /
              (minutes(currentPeriod.end) - minutes(currentPeriod.start)),
          ),
        )
      : 0;
  const [chosen, setChosen] = useState("");
  const active =
    days.find((day) => day.id === (selectedDay ?? chosen)) ?? days.find(isToday) ?? days[0];
  const activeSummary = active ? renderDaySummary?.(active) : null;
  const cell = (day: TimetableDay, period: Period) =>
    renderCell(day, period) ?? (
      <span className="timetable-empty">{moduleI18n.t("timetable:copy.noTeaching")}</span>
    );
  return (
    <div className="timetable-container" ref={containerRef} aria-busy={pending}>
      {pending && (
        <span className="sr-only" role="status">
          {t("common.loading")}
        </span>
      )}
      <Panel
        padded={false}
        className="timetable-board"
        data-compact={compact || undefined}
        data-view={fitsWeek ? view : "day"}
      >
        <PanelToolbar compact={compact}>
          <div className="ui-stack gap-3 w-full">
            <PanelHeader
              title={compact ? <span className="sr-only">{label}</span> : label}
              description={description}
              actions={actions}
            />
            {(toolbar || !compact) && (
              <fieldset
                className="timetable-toolbar"
                aria-label={moduleI18n.t("timetable:copy.viewAndFilters", { value0: label })}
              >
                {toolbar}
                {fitsWeek && !compact && (
                  <ChoiceGroup
                    label={moduleI18n.t("timetable:copy.displayScope")}
                    value={view}
                    onChange={setView}
                    options={[
                      { value: "week", label: moduleI18n.t("timetable:copy.week2") },
                      { value: "day", label: moduleI18n.t("timetable:copy.day") },
                    ]}
                  />
                )}
                {clock &&
                  showingToday &&
                  (currentPeriod ||
                    (periods.some((period) => period.end <= clock.time) &&
                      periods.some((period) => period.start > clock.time))) && (
                    <div className="timetable-clock">
                      <time
                        dateTime={`${clock.day}T${clock.time}`}
                        title={moduleI18n.t("timetable:copy.currentSchoolTimeEuropePrague")}
                      >
                        {clock.time}
                      </time>
                      {currentPeriod?.position != null && (
                        <Badge kind="time">
                          {currentPeriod.position}
                          {moduleI18n.t("timetable:copy.period2")}
                        </Badge>
                      )}
                      {showingToday &&
                        !currentPeriod &&
                        periods.some((period) => period.end <= clock.time) &&
                        periods.some((period) => period.start > clock.time) && (
                          <Badge>{moduleI18n.t("timetable:copy.break2")}</Badge>
                        )}
                    </div>
                  )}
              </fieldset>
            )}
          </div>
        </PanelToolbar>
        <section className="timetable-desktop" aria-label={label}>
          <table className="timetable-grid">
            <colgroup>
              <col className="timetable-day-column" />
              {periods.map((period) => (
                <col key={period.id} />
              ))}
            </colgroup>
            <caption className="sr-only">{label}</caption>
            <thead>
              <tr>
                <th scope="col">{moduleI18n.t("timetable:copy.day")}</th>
                {periods.map((period) => (
                  <th
                    key={period.id}
                    scope="col"
                    data-current-period={currentPeriod?.id === period.id || undefined}
                  >
                    {(pending || period.position != null) && (
                      <strong>{pending ? <Skeleton /> : `${period.position}.`}</strong>
                    )}
                    <span>{pending ? <Skeleton /> : `${period.start}–${period.end}`}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.id}>
                  <th scope="row" aria-label={day.label}>
                    <strong title={day.label}>{day.shortLabel ?? day.label}</strong>
                    {day.detail && <span>{day.detail}</span>}
                    {isToday(day) && <ValueText>{moduleI18n.t("timetable:copy.today")}</ValueText>}
                    {renderDaySummary?.(day)}
                  </th>
                  {periods.map((period) => (
                    <td
                      key={period.id}
                      data-current-cell={
                        (isToday(day) && currentPeriod?.id === period.id) || undefined
                      }
                    >
                      <div className="timetable-cell-content">{cell(day, period)}</div>
                      {isToday(day) && currentPeriod?.id === period.id && (
                        <span
                          className="timetable-now-line"
                          style={{ left: `${progress * 100}%` }}
                          aria-hidden="true"
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <div className="timetable-mobile">
          <nav
            className="timetable-day-picker"
            aria-label={moduleI18n.t("timetable:copy.day2", { value0: label })}
          >
            <ChoiceGroup
              label={moduleI18n.t("timetable:copy.timetableDay")}
              value={active?.id ?? ""}
              onChange={onDayChange ?? setChosen}
              options={days.map((day) => ({
                value: day.id,
                label: moduleI18n.t("timetable:copy.label", {
                  value0: day.label.slice(0, 2),
                  value1: day.detail ? ` ${day.detail}` : "",
                }),
                content: (
                  <span className="timetable-day-option">
                    <span>{day.label.slice(0, 2)}</span>
                    {day.detail && <span>{day.detail}</span>}
                  </span>
                ),
              }))}
            />
          </nav>
          {activeSummary && <PanelToolbar>{activeSummary}</PanelToolbar>}
          {active && (
            <ol
              className="timetable-agenda"
              aria-label={moduleI18n.t("timetable:copy.label4", {
                value0: label,
                value1: active.label,
              })}
            >
              {periods.map((period) => {
                const content = renderCell(active, period);
                const current = isToday(active) && currentPeriod?.id === period.id;
                return (
                  <li
                    key={period.id}
                    data-empty={content == null || undefined}
                    data-current-cell={current || undefined}
                  >
                    <div className="timetable-agenda-time">
                      <strong>
                        {pending ? (
                          <Skeleton />
                        ) : period.position != null ? (
                          moduleI18n.t("timetable:copy.period4", { value0: period.position })
                        ) : (
                          period.start
                        )}
                      </strong>
                      <span className="timetable-agenda-time-range">
                        <time>{period.start}</time>
                        <span aria-hidden="true">{"–"}</span>
                        <time>{period.end}</time>
                      </span>
                      {current && <Badge>{moduleI18n.t("timetable:copy.now")}</Badge>}
                    </div>
                    <div className="timetable-agenda-cell">
                      {content ?? (
                        <span className="timetable-empty">
                          {moduleI18n.t("timetable:copy.freePeriod")}
                        </span>
                      )}
                      {current && (
                        <progress
                          className="timetable-agenda-progress"
                          value={progress}
                          max={1}
                          aria-label={moduleI18n.t("timetable:copy.currentLessonProgress")}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        {footer && <PanelToolbar compact={compact}>{footer}</PanelToolbar>}
      </Panel>
    </div>
  );
}
