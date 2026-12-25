import type { Row } from "@bod/core";

import {
  addDays,
  Button,
  DatePicker,
  dateLabel,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  monday,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordDialog,
  ReferenceScopeProvider,
  request,
  resourcePath,
  Tooltip,
  today,
  useTranslation as useModuleTranslation,
  WorkflowDialog,
} from "@bod/core";

import { cycleWeek } from "../../cycles/cycle";
import { useAcademicCalendar } from "../hooks/useAcademicCalendar";

export function AcademicCalendar({ plan }: { plan: Row }) {
  useModuleTranslation("timetable");
  const {
    getResource,
    refresh,
    queries,
    days,
    weekDates,
    weeks,
    phases,
    year,
    month,
    setMonth,
    editing,
    setEditing,
    locked,
    generating,
    setGenerating,
    calendarAction,
  } = useAcademicCalendar({ plan });
  if (queries.some((query) => query.isPending))
    return (
      <LoadingState layout="canvas">
        {moduleI18n.t("timetable:copy.loadingTheTeachingCalendar")}
      </LoadingState>
    );
  if (queries.some((query) => query.isError))
    return (
      <ErrorState
        error={queries.find((query) => query.isError)?.error}
        onRetry={() => Promise.all(queries.map((query) => query.refetch()))}
      />
    );
  const start = `${month}-01`,
    first = monday(start);
  const current = today();
  const mondays = Array.from({ length: 6 }, (_, index) => addDays(first, index * 7)).filter(
    (day) => day <= `${month}-31`,
  );
  const weekday = new Intl.DateTimeFormat(moduleI18n.resolvedLanguage, {
    weekday: "short",
    timeZone: "UTC",
  });
  const weekdayLabels = Array.from({ length: 7 }, (_, i) =>
    weekday.format(new Date(Date.UTC(2026, 0, 5 + i))),
  );
  const weekId = (date: string) =>
    weekDates.find((week) => week.week_starts_on === date)?.cycle_week_id ??
    cycleWeek(String(plan.cycle_anchor_monday ?? ""), date, phases);
  const code = (id: unknown) => String(weeks.find((row) => row.id === id)?.code ?? "—");
  const saved = editing
    ? editing.kind === "day"
      ? days.find((row) => row.calendar_date === editing.date)
      : weekDates.find((row) => row.week_starts_on === editing.date)
    : undefined;
  const resource = getResource(
    editing?.kind === "week" ? "teaching_plan_calendar_weeks" : "teaching_plan_calendar_days",
  );
  return (
    <section className="ui-stack" aria-label={moduleI18n.t("timetable:copy.schoolYearCalendar")}>
      <Panel className="ui-stack">
        <PanelHeader
          title={moduleI18n.t("timetable:copy.teachingCalendar")}
          description={
            !locked &&
            moduleI18n.t("timetable:copy.chooseADayForHolidaysDaysOff", {
              value0: calendarAction
                ? moduleI18n.t("timetable:copy.recalculatingWeeksPreservesManualExceptions")
                : "",
            })
          }
          actions={
            <>
              <DatePicker
                aria-label={moduleI18n.t("timetable:copy.displayedMonth")}
                selection="month"
                required
                fieldWidth="short"
                value={`${month}-01`}
                onChange={(value) => setMonth(value.slice(0, 7))}
              />
              {!locked && calendarAction && (
                <Button disabled={!phases.length} onClick={() => setGenerating(true)}>
                  {weekDates.length
                    ? moduleI18n.t("timetable:copy.recalculateWeeksFromTheCycle")
                    : moduleI18n.t("timetable:copy.createWeeksFromTheCycle")}
                </Button>
              )}
            </>
          }
        />

        <section
          className="visual-calendar"
          aria-label={moduleI18n.t("timetable:copy.daysOfTheMonth")}
        >
          <div className="visual-calendar-row visual-calendar-labels" aria-hidden="true">
            <span>{moduleI18n.t("timetable:copy.weekType")}</span>
            {weekdayLabels.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          {mondays.map((start) => {
            const row = weekDates.find((week) => week.week_starts_on === start);
            const weekCode = code(weekId(start));
            const status = row?.is_override
              ? moduleI18n.t("timetable:copy.manualException")
              : row
                ? moduleI18n.t("timetable:copy.savedWeek")
                : moduleI18n.t("timetable:copy.cyclePreview");
            const weekName = moduleI18n.t("timetable:loads.week", { code: weekCode });
            const editable =
              !locked &&
              (!year ||
                (start < String(year.ends_on) && addDays(start, 6) >= String(year.starts_on)));
            return (
              <div className="visual-calendar-row" key={start}>
                <div className="visual-calendar-week">
                  {editable ? (
                    <NavigationButton
                      size="default"
                      title={moduleI18n.t("timetable:copy.changeWeek")}
                      aria-label={moduleI18n.t("timetable:copy.editCalendarWeek", {
                        code: weekCode,
                        date: dateLabel(start),
                      })}
                      onClick={() => setEditing({ kind: "week", date: start })}
                    >
                      {weekName}
                    </NavigationButton>
                  ) : (
                    <strong>{weekName}</strong>
                  )}
                  <span>{status}</span>
                </div>
                {weekdayLabels.map((label, index) => {
                  const day = addDays(start, index);
                  const record = days.find((item) => item.calendar_date === day);
                  const teaching = record ? !!record.is_teaching_day : index < 5;
                  const outside =
                    !!year && (day < String(year.starts_on) || day >= String(year.ends_on));
                  const description = moduleI18n.t("timetable:copy.label2", {
                    value0: dateLabel(day),
                    value1: teaching
                      ? moduleI18n.t("timetable:copy.teaching")
                      : moduleI18n.t("timetable:copy.noTeaching"),
                    value2: record?.reason ? `, ${record.reason}` : "",
                  });
                  return (
                    <Tooltip key={day} label={description}>
                      <button
                        type="button"
                        className="visual-calendar-day focus-visible:outline-2 focus-visible:outline-(--color-ring) enabled:hover:bg-(--color-surface-hover)"
                        data-outside={!day.startsWith(month) || outside}
                        data-off={!teaching}
                        data-exception={!!record || undefined}
                        aria-current={day === current ? "date" : undefined}
                        disabled={locked || outside}
                        aria-label={description}
                        onClick={() => setEditing({ kind: "day", date: day })}
                      >
                        <span className="visual-calendar-weekday">{label}</span>
                        <strong>{Number(day.slice(8))}</strong>
                        {record && (
                          <span className="visual-calendar-note">
                            {String(
                              record.reason ||
                                (teaching
                                  ? moduleI18n.t("timetable:copy.teaching2")
                                  : moduleI18n.t("timetable:copy.dayOff")),
                            )}
                          </span>
                        )}
                      </button>
                    </Tooltip>
                  );
                })}
              </div>
            );
          })}
        </section>
        {locked && (
          <p className="text-sm text-(--color-muted-foreground)">
            {moduleI18n.t("timetable:copy.thePlanIsLockedTheCalendarIs")}
          </p>
        )}
      </Panel>
      {generating && calendarAction && (
        <WorkflowDialog workflow={calendarAction} row={plan} onClose={() => setGenerating(false)} />
      )}
      {editing && (
        <ReferenceScopeProvider value={{ teaching_cycle_weeks: { teaching_plan_id: plan.id } }}>
          <RecordDialog
            key={`${editing.kind}:${editing.date}`}
            title={
              editing.kind === "day"
                ? moduleI18n.t("timetable:copy.teachingOn", { value0: dateLabel(editing.date) })
                : moduleI18n.t("timetable:copy.weekStarting", { value0: dateLabel(editing.date) })
            }
            editing={!!saved}
            initial={
              saved ??
              (editing.kind === "day"
                ? { is_teaching_day: false }
                : { cycle_week_id: weekId(editing.date), is_override: true })
            }
            fields={resource.fields.filter(
              (field) =>
                !["teaching_plan_id", "calendar_date", "week_starts_on", "is_override"].includes(
                  field.name,
                ),
            )}
            onClose={() => setEditing(null)}
            onSave={async (values) => {
              if (saved && resource.parsePatch)
                await request("PATCH", resourcePath(resource, saved), {
                  body: resource.parsePatch({
                    ...values,
                    ...(editing.kind === "week" ? { is_override: true } : {}),
                  }),
                });
              else
                await request("POST", resource.path, {
                  body: resource.parseCreate({
                    ...values,
                    ...(editing.kind === "week" ? { is_override: true } : {}),
                    teaching_plan_id: plan.id,
                    ...(editing.kind === "day"
                      ? { calendar_date: editing.date }
                      : { week_starts_on: editing.date }),
                  }),
                });
              await refresh();
              setEditing(null);
            }}
          />
        </ReferenceScopeProvider>
      )}
    </section>
  );
}
