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
  Panel,
  PanelHeader,
  RecordDialog,
  ReferenceScopeProvider,
  request,
  resourcePath,
  useTranslation as useModuleTranslation,
  WorkflowDialog,
} from "@bod/core";

import { cycleWeek } from "../../cycles/cycle";
import { useAcademicCalendar } from "../useAcademicCalendar";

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
  const weekId = (day: string) =>
    weekDates.find((row) => row.week_starts_on === monday(day))?.cycle_week_id ??
    cycleWeek(String(plan.cycle_anchor_monday ?? ""), day, phases);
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
          eyebrow={moduleI18n.t("timetable:copy.theYearAtAGlance")}
          title={moduleI18n.t("timetable:copy.teachingCalendar")}
          description={moduleI18n.t("timetable:copy.chooseADayForHolidaysDaysOff", {
            value0:
              !locked && calendarAction
                ? moduleI18n.t("timetable:copy.recalculatingWeeksPreservesManualExceptions")
                : "",
          })}
          actions={
            !locked &&
            calendarAction && (
              <Button disabled={!phases.length} onClick={() => setGenerating(true)}>
                {weekDates.length
                  ? moduleI18n.t("timetable:copy.recalculateWeeksFromTheCycle")
                  : moduleI18n.t("timetable:copy.createWeeksFromTheCycle")}
              </Button>
            )
          }
        />
        <div className="visual-calendar-toolbar">
          <DatePicker
            aria-label={moduleI18n.t("timetable:copy.displayedMonth")}
            selection="month"
            required
            fieldWidth="standard"
            value={`${month}-01`}
            onChange={(value) => setMonth(value.slice(0, 7))}
          />
        </div>
        <div className="ui-stack">
          <div className="visual-calendar" aria-hidden="true">
            {Array.from({ length: 7 }, (_, index) =>
              new Intl.DateTimeFormat(moduleI18n.resolvedLanguage, {
                weekday: "short",
                timeZone: "UTC",
              }).format(new Date(Date.UTC(2026, 0, 5 + index))),
            ).map((day) => (
              <span key={day} className="py-1 text-center text-xs text-(--color-muted-foreground)">
                {day}
              </span>
            ))}
          </div>
          <section
            className="visual-calendar"
            aria-label={moduleI18n.t("timetable:copy.daysOfTheMonth")}
          >
            {Array.from({ length: 42 }, (_, i) => addDays(first, i)).map((day) => {
              const record = days.find((row) => row.calendar_date === day),
                weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
              const teaching = record ? !!record.is_teaching_day : weekday !== 0 && weekday !== 6;
              const outside =
                !!year && (day < String(year.starts_on) || day >= String(year.ends_on));
              const materialized = weekDates.some((row) => row.week_starts_on === monday(day));
              return (
                <button
                  tabIndex={0}
                  key={day}
                  type="button"
                  className="visual-calendar-day focus-visible:outline-2 focus-visible:outline-(--color-ring) enabled:hover:bg-(--color-surface-hover)"
                  data-outside={!day.startsWith(month) || outside}
                  data-off={!teaching}
                  disabled={locked || outside}
                  aria-label={moduleI18n.t("timetable:copy.label2", {
                    value0: dateLabel(day),
                    value1: teaching
                      ? moduleI18n.t("timetable:copy.teaching")
                      : moduleI18n.t("timetable:copy.noTeaching"),
                    value2: record?.reason ? `, ${record.reason}` : "",
                  })}
                  onClick={() => setEditing({ kind: "day", date: day })}
                >
                  <span className="flex flex-wrap justify-between gap-1 text-xs">
                    <strong>{Number(day.slice(8))}</strong>
                    <span>
                      {code(weekId(day))}
                      {materialized ? "" : "*"}
                    </span>
                  </span>
                  <span className="visual-calendar-note mt-3 block break-words text-xs text-(--color-muted-foreground)">
                    {String(
                      record?.reason ??
                        (teaching
                          ? moduleI18n.t("timetable:copy.teaching2")
                          : moduleI18n.t("timetable:copy.dayOff")),
                    )}
                  </span>
                  {record && (
                    <span className="mt-1 block text-xs font-semibold">
                      {moduleI18n.t("timetable:copy.exception")}
                    </span>
                  )}
                </button>
              );
            })}
          </section>
          <p className="text-xs text-(--color-muted-foreground)">
            {moduleI18n.t("timetable:copy.previewBasedOnTheRepeatingCycleWeeks")}
          </p>
        </div>
      </Panel>
      <Panel className="ui-stack">
        <PanelHeader level="h3" title={moduleI18n.t("timetable:copy.weekTypesInThisMonth")} />
        <div className="visual-ribbon">
          {Array.from({ length: 6 }, (_, i) => addDays(first, i * 7)).map((day) => {
            const row = weekDates.find((row) => row.week_starts_on === day);
            return (
              <div key={day} className="visual-phase">
                <p className="text-xs text-(--color-muted-foreground)">
                  {moduleI18n.t("timetable:copy.from")}
                  {dateLabel(day)}
                </p>
                <strong className="my-2 text-2xl">{code(weekId(day))}</strong>
                <p className="mb-3 text-xs text-(--color-muted-foreground)">
                  {row?.is_override
                    ? moduleI18n.t("timetable:copy.manualException")
                    : row
                      ? moduleI18n.t("timetable:copy.savedWeek")
                      : moduleI18n.t("timetable:copy.cyclePreview")}
                </p>
                {!locked && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditing({ kind: "week", date: day })}
                  >
                    {moduleI18n.t("timetable:copy.changeWeek")}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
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
