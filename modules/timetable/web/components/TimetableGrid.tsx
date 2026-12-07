import type { ReactNode } from "react";

import {
  Badge,
  ChoiceGroup,
  Panel,
  PanelHeader,
  PanelToolbar,
  Skeleton,
  useSchoolClock,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import "../grid.css";
import { useTimetableLayout } from "../hooks/useTimetableLayout";

export interface TimetableDay {
  id: string;
  label: string;
  detail?: string;
  current?: boolean;
}
export interface TimetablePeriod {
  id: string;
  position: number;
  start: string;
  end: string;
}

/** Shared axes, empty cells and narrow-screen presentation for every timetable role. */
export function TimetableGrid({
  label,
  pending = false,
  days,
  periods,
  renderCell,
  toolbar,
  selectedDay,
  onDayChange,
}: {
  label: string;
  pending?: boolean;
  days: TimetableDay[];
  periods: TimetablePeriod[];
  renderCell: (day: TimetableDay, period: TimetablePeriod) => ReactNode;
  toolbar?: ReactNode;
  selectedDay?: string;
  onDayChange?: (day: string) => void;
}) {
  const { t } = useTranslation();
  const [view, setView] = useState("week");
  const { containerRef, fitsWeek } = useTimetableLayout(periods.length);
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
  const cell = (day: TimetableDay, period: TimetablePeriod) =>
    renderCell(day, period) ?? <span className="timetable-empty">Volno</span>;
  return (
    <div className="timetable-container" ref={containerRef} aria-busy={pending}>
      {pending && (
        <span className="sr-only" role="status">
          {t("common.loading")}
        </span>
      )}
      <Panel padded={false} className="timetable-board" data-view={fitsWeek ? view : "day"}>
        <PanelToolbar>
          <div className="ui-stack w-full">
            <PanelHeader title={label} />
            <fieldset className="timetable-toolbar" aria-label={`${label}: zobrazení a filtry`}>
              {toolbar}
              {fitsWeek && (
                <ChoiceGroup
                  label="Rozsah zobrazení"
                  value={view}
                  onChange={setView}
                  options={[
                    { value: "week", label: "Týden" },
                    { value: "day", label: "Den" },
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
                      title="Aktuální čas ve škole (Europe/Prague)"
                    >
                      {clock.time}
                    </time>
                    {currentPeriod && <Badge>{currentPeriod.position}. hodina</Badge>}
                    {showingToday &&
                      !currentPeriod &&
                      periods.some((period) => period.end <= clock.time) &&
                      periods.some((period) => period.start > clock.time) && (
                        <Badge>Přestávka</Badge>
                      )}
                  </div>
                )}
            </fieldset>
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
                <th scope="col">Den</th>
                {periods.map((period) => (
                  <th
                    key={period.id}
                    scope="col"
                    data-current-period={currentPeriod?.id === period.id || undefined}
                  >
                    <strong>{pending ? <Skeleton /> : `${period.position}.`}</strong>
                    <span>{pending ? <Skeleton /> : `${period.start}–${period.end}`}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.id}>
                  <th scope="row">
                    <strong>{day.label}</strong>
                    {day.detail && <span>{day.detail}</span>}
                    {isToday(day) && <Badge>Dnes</Badge>}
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
          <nav className="timetable-day-picker" aria-label={`${label}: den`}>
            <ChoiceGroup
              label="Den rozvrhu"
              value={active?.id ?? ""}
              onChange={onDayChange ?? setChosen}
              options={days.map((day) => ({
                value: day.id,
                label: `${day.label.slice(0, 2)}${day.detail ? ` ${day.detail}` : ""}`,
                content: (
                  <span className="timetable-day-option">
                    <span>{day.label.slice(0, 2)}</span>
                    {day.detail && <span>{day.detail}</span>}
                  </span>
                ),
              }))}
            />
          </nav>
          {active && (
            <ol className="timetable-agenda" aria-label={`${label}: ${active.label}`}>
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
                      <strong>{pending ? <Skeleton /> : `${period.position}. hodina`}</strong>
                      <span className="timetable-agenda-time-range">
                        <time>{period.start}</time>
                        <span aria-hidden="true">–</span>
                        <time>{period.end}</time>
                      </span>
                      {current && <Badge>Teď</Badge>}
                    </div>
                    <div className="timetable-agenda-cell">
                      {content ?? <span className="timetable-empty">Volná hodina</span>}
                      {current && (
                        <progress
                          className="timetable-agenda-progress"
                          value={progress}
                          max={1}
                          aria-label="Průběh aktuální hodiny"
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </Panel>
    </div>
  );
}
