import type { CSSProperties, ReactNode } from "react";
import type { WeekPosition } from "../hooks/useWeekViewport";

import {
  ChoiceGroup,
  DayStrip,
  NavigationButton,
  observeBarHeight,
  Panel,
  PanelHeader,
  PanelToolbar,
  Skeleton,
  Tooltip,
  useTranslation,
} from "@bod/core";
import { useLayoutEffect, useRef, useState } from "react";

import { clockMinutes } from "../bell-schedule";
import "../grid.css";
import { moveGridFocus, useGridMotion } from "../grid-interaction";
import { PeriodMarker } from "./PeriodMarker";
import { SchoolClock } from "./SchoolClock";
import { WeekViewport } from "./WeekViewport";

export interface TimetableDay {
  id: string;
  label: string;
  shortLabel?: string;
  detail?: string;
  current?: boolean;
  summary?: ReactNode;
  breakPeriod?: Pick<TimetablePeriod, "id" | "start" | "end"> & { label: string };
}

export interface TimetablePeriod {
  id: string;
  position?: number;
  start: string;
  end: string;
}

type Controls = (daily: boolean, mode: ReactNode) => ReactNode;

// pro rozvrzeni vyuky, siroky obsah posouvej uvnitr platna.
export function TimetableGrid<Period extends TimetablePeriod>({
  label,
  corner,
  actions,
  description,
  pending = false,
  incomplete = false,
  days: availableDays,
  weekdaysOnly = false,
  periods,
  renderCell,
  blockKey,
  onOpenDay,
  toolbar,
  footer,
  compact = false,
  defaultDay = "",
  selectedDay,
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
  incomplete?: boolean;
  days: TimetableDay[];
  weekdaysOnly?: boolean;
  periods: Period[];
  blockKey?: (day: TimetableDay, period: Period) => string | undefined;
  renderCell: (day: TimetableDay, period: Period) => ReactNode;
  onOpenDay?: (id: string) => void;
  toolbar?: ReactNode;
  footer?: ReactNode;
  compact?: boolean;
  defaultDay?: string;
  selectedDay?: string;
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
  const containerRef = useRef<HTMLDivElement>(null);
  const [localView, setLocalView] = useState<string>(view);
  const currentView = onViewChange ? view : localView;
  const [chosen, setChosen] = useState(defaultDay);
  const daily = currentView === "day";
  const weekPosition = useRef<WeekPosition | null>(null);
  // po vyberu vsedniho dne nesmi z nabidky zmizet vikend
  const days = !daily && weekdaysOnly ? availableDays.slice(0, 5) : availableDays;
  const active =
    days.find((day) => day.id === (selectedDay ?? chosen)) ??
    days.find((day) => day.current) ??
    days[0];
  const openingDay = useRef(false);
  useLayoutEffect(() => {
    if (!daily || !openingDay.current) return;
    openingDay.current = false;
    containerRef.current
      ?.querySelector<HTMLButtonElement>(".schedule-period .ui-date-range-control")
      ?.focus();
  }, [daily]);
  // spojeni meni jen tvar, kazda hodina si ponecha vlastni fokus a akce
  function blocks(day: TimetableDay) {
    return blockKey && !pending ? periods.map((period) => blockKey(day, period)) : [];
  }
  const agendaBlocks = active && daily ? blocks(active) : [];
  const agenda = active && daily ? periods.map((period) => renderCell(active, period)) : [];
  const trimDay = workspace && !pending;
  const firstSlot = trimDay ? agenda.findIndex((content) => content != null) : 0;
  const lastSlot = trimDay
    ? agenda.findLastIndex(
        (content, index) => content != null || periods[index]?.id === active?.breakPeriod?.id,
      )
    : periods.length - 1;
  const dayOff = firstSlot < 0;
  const date = (daily ? active : days[0])?.id ?? "";
  const range = (daily ? [date] : days.map((day) => day.id)).join(",");
  const clock =
    dated && !pending ? <SchoolClock root={containerRef} periods={periods} range={range} /> : null;
  useGridMotion(containerRef, date, `${perspective}:${daily}`, pending, workspace);
  const Surface = workspace ? "div" : Panel;
  const mode =
    compact || onViewChange ? (
      <ChoiceGroup
        variant="filter"
        layout={workspace ? "scroll" : "grid"}
        label={t("copy.displayScope")}
        value={currentView}
        onChange={onViewChange ?? setLocalView}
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
    return observeBarHeight(root, header, "--schedule-bar");
  }, [workspace]);
  const inlineToolbar = compact && !description && !toolbar;
  const dayLabel = (day: TimetableDay) => [day.label, day.detail].filter(Boolean).join(" ");
  function gap(index: number) {
    const prev = periods[index - 1],
      next = periods[index];
    if (!prev?.end || !next?.start) return;
    const minutes = clockMinutes(next.start) - clockMinutes(prev.end);
    return minutes > 0 ? t("board.nearby", { count: minutes }) : undefined;
  }
  return (
    <div
      className="timetable-container"
      ref={containerRef}
      style={{ "--period-count": periods.length, "--day-count": days.length } as CSSProperties}
    >
      <Surface
        {...(workspace ? {} : { padded: false })}
        className="timetable-board"
        data-workspace={workspace || undefined}
        data-compact={compact || undefined}
        data-view={daily ? "day" : "week"}
      >
        {workspace ? (
          <div className="schedule-controls ui-navigation-surface ui-safe-inline">
            {controls ? controls(daily, mode) : <Skeleton variant="title" />}
          </div>
        ) : (
          <PanelToolbar compact={compact}>
            <div
              data-compact={!inlineToolbar || undefined}
              className={inlineToolbar ? "timetable-toolbar w-full" : "ui-stack w-full"}
            >
              {inlineToolbar && actions ? (
                <fieldset
                  className="timetable-toolbar ui-filter-surface timetable-edit-bar"
                  aria-label={t("copy.viewAndFilters", { value0: label })}
                >
                  {mode}
                  {actions}
                </fieldset>
              ) : compact && !description ? (
                actions
              ) : (
                <PanelHeader title={label} description={description} actions={actions} />
              )}
              {!(inlineToolbar && actions) && (toolbar || mode) && (
                <fieldset
                  className="timetable-toolbar ui-filter-surface"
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
        {pending && !periods.length && (
          <div className="ui-stack" data-skeleton-group="" aria-hidden="true">
            {(daily ? [active] : days).map(
              (day) => day && <Skeleton key={day.id} grouped variant="block" />,
            )}
          </div>
        )}
        {periods.length > 0 &&
          (!daily ? (
            <WeekViewport
              workspace={workspace}
              label={label}
              corner={corner}
              compact={compact}
              pending={pending}
              periods={periods}
              position={weekPosition}
              clock={clock}
              gap={gap}
            >
              <tbody>
                {days.map((day) => {
                  const weekBlocks = blocks(day);
                  const cells = periods.map((period) => renderCell(day, period));
                  const heading = (
                    <>
                      <Tooltip label={day.label}>
                        <strong>
                          <span>{day.shortLabel ?? day.label}</span>
                          {dated && <span className="timetable-today">{t("copy.today")}</span>}
                        </strong>
                      </Tooltip>
                      {day.detail && <span className="timetable-date">{day.detail}</span>}
                    </>
                  );
                  const empty = workspace && !pending && cells.every((cell) => cell == null);
                  return (
                    <tr key={day.id}>
                      <th scope="row" data-school-day={day.id} aria-label={dayLabel(day)}>
                        {onOpenDay && !pending ? (
                          <NavigationButton
                            className="timetable-open-day"
                            size="default"
                            aria-description={t("board.openDay", { day: dayLabel(day) })}
                            onClick={() => {
                              openingDay.current = true;
                              onOpenDay(day.id);
                            }}
                          >
                            {heading}
                          </NavigationButton>
                        ) : (
                          heading
                        )}
                      </th>
                      {empty ? (
                        <td colSpan={periods.length} className="timetable-day-off">
                          <span>{t(incomplete ? "board.unverified" : "copy.noTeaching")}</span>
                        </td>
                      ) : (
                        periods.map((period, index) => (
                          <td
                            key={period.id}
                            data-continued={
                              (weekBlocks[index] && weekBlocks[index] === weekBlocks[index - 1]) ||
                              undefined
                            }
                            data-empty={
                              (cells[index] == null && day.breakPeriod?.id !== period.id) ||
                              undefined
                            }
                            data-slot={`${day.id}:${period.id}`}
                            data-school-day={day.id}
                            data-period={period.id}
                          >
                            <div className="timetable-cell-content">
                              {cells[index] ??
                                (day.breakPeriod?.id === period.id ? (
                                  <span className="timetable-empty timetable-break">
                                    {day.breakPeriod.label}
                                    {(day.breakPeriod.start !== period.start ||
                                      day.breakPeriod.end !== period.end) && (
                                      <span>
                                        {day.breakPeriod.start}–{day.breakPeriod.end}
                                      </span>
                                    )}
                                  </span>
                                ) : (
                                  <span className="timetable-empty">
                                    <span className={workspace ? "sr-only" : undefined}>
                                      {t(incomplete ? "board.unverified" : "copy.noTeaching")}
                                    </span>
                                  </span>
                                ))}
                            </div>
                          </td>
                        ))
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </WeekViewport>
          ) : (
            <div
              className="timetable-day-view"
              aria-busy={pending}
              data-skeleton-group={pending || undefined}
            >
              {!workspace && (
                <nav
                  className="timetable-day-picker"
                  aria-label={t("copy.day2", { value0: label })}
                >
                  <DayStrip
                    stretch
                    label={t("copy.timetableDay")}
                    value={active?.id ?? ""}
                    onChange={setChosen}
                    days={days.map((day) => ({
                      value: day.id,
                      label: dayLabel(day),
                      weekday: day.shortLabel ?? day.label.slice(0, 2),
                      date: day.detail ? day.id : undefined,
                    }))}
                  />
                </nav>
              )}
              {active?.summary &&
                (workspace ? (
                  <div className="schedule-lunch">{active.summary}</div>
                ) : (
                  <PanelToolbar>{active.summary}</PanelToolbar>
                ))}
              {dayOff && !feedback && (
                <div className="schedule-empty">
                  <p role="status">{t(incomplete ? "board.unverified" : "board.dayOff")}</p>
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
                    const pause =
                      !content && active.breakPeriod?.id === period.id
                        ? active.breakPeriod
                        : undefined;
                    const time = pause ?? period;
                    return (
                      <li
                        key={period.id}
                        data-continued={
                          (agendaBlocks[index] &&
                            agendaBlocks[index] === agendaBlocks[index - 1]) ||
                          undefined
                        }
                        data-empty={content == null || undefined}
                        data-school-day={active.id}
                        data-period={period.id}
                        data-slot={`${active.id}:${period.id}`}
                      >
                        <Tooltip label={pause ? undefined : gap(index)}>
                          <div className="timetable-agenda-time">
                            {workspace && <PeriodMarker position={period.position} />}
                            {pending && !period.start ? (
                              <strong className={workspace ? "sr-only" : undefined}>
                                <Skeleton grouped />
                              </strong>
                            ) : !workspace && !pause && period.position != null ? (
                              <strong>{t("copy.period4", { value0: period.position })}</strong>
                            ) : null}
                            <span className="timetable-agenda-time-range">
                              {time.start && time.end ? (
                                <>
                                  <time>{time.start}</time>
                                  <span aria-hidden="true">{"–"}</span>
                                  <time>{time.end}</time>
                                </>
                              ) : (
                                <Skeleton grouped />
                              )}
                            </span>
                            {dated && <span className="timetable-today">{t("copy.now")}</span>}
                          </div>
                        </Tooltip>
                        <div className="timetable-agenda-cell">
                          {content ?? (
                            <span className="timetable-empty">
                              {pause?.label ??
                                t(incomplete ? "board.unverified" : "copy.freePeriod")}
                            </span>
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
