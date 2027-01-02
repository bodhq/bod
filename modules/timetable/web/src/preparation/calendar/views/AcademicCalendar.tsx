import type { Row } from "@bod/core";

import {
  addDays,
  Button,
  CreateButton,
  DatePicker,
  dateLabel,
  ErrorState,
  i18n as moduleI18n,
  monday,
  monthRange,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordDialog,
  ReferenceScopeProvider,
  request,
  resourcePath,
  Skeleton,
  standaloneLabel,
  Tooltip,
  today,
  useTranslation as useModuleTranslation,
  WorkflowDialog,
} from "@bod/core";
import { ChevronLeft, ChevronRight, Eye, Pencil } from "lucide-react";
import { useMemo } from "react";

import { cycleWeek } from "../../cycles/cycle";
import { CalendarBatchHistory } from "../components/CalendarBatchHistory";
import { DaysOffForm } from "../components/DaysOffForm";
import { MonthAgenda } from "../components/MonthAgenda";
import { useAcademicCalendar } from "../hooks/useAcademicCalendar";
import "../month.css";
import { monthEntries } from "../month-entries";

export function AcademicCalendar({ plan }: { plan: Row }) {
  const { t } = useModuleTranslation();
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
    addingDaysOff,
    setAddingDaysOff,
    generating,
    setGenerating,
    calendarAction,
  } = useAcademicCalendar({ plan });
  const agenda = useMemo(() => monthEntries(month, days, year), [month, days, year]);
  const pending = queries.some((query) => query.isPending);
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
    standaloneLabel(
      weekday.format(new Date(Date.UTC(2026, 0, 5 + i))),
      moduleI18n.resolvedLanguage,
    ),
  );
  const daysByDate = new Map(days.map((item) => [String(item.calendar_date), item]));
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
      <Panel stack="compact">
        <PanelHeader
          variant="page"
          title={moduleI18n.t("timetable:planner.step.calendar")}
          description={
            locked
              ? moduleI18n.t("timetable:planner.calendarHint")
              : moduleI18n.t("timetable:month.edit")
          }
        />
        <div className="month-layout">
          <div className="ui-stack" data-compact="true">
            <div className="ui-filter-surface calendar-controls">
              <div className="visual-calendar-month">
                <NavigationButton
                  title={t("date.previousMonth")}
                  aria-label={t("date.previousMonth")}
                  disabled={!!year && month <= String(year.starts_on).slice(0, 7)}
                  onClick={() => setMonth(addDays(start, -1).slice(0, 7))}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </NavigationButton>
                <DatePicker
                  aria-label={moduleI18n.t("timetable:copy.displayedMonth")}
                  selection="month"
                  required
                  fieldWidth="standard"
                  min={year ? `${String(year.starts_on).slice(0, 7)}-01` : undefined}
                  max={year ? addDays(String(year.ends_on), -1) : undefined}
                  value={start}
                  onChange={(value) => setMonth(value.slice(0, 7))}
                />
                <NavigationButton
                  title={t("date.nextMonth")}
                  aria-label={t("date.nextMonth")}
                  disabled={!!year && month >= addDays(String(year.ends_on), -1).slice(0, 7)}
                  onClick={() => setMonth(addDays(monthRange(start).to, 1).slice(0, 7))}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </NavigationButton>
              </div>
              {!locked && year && (
                <>
                  {agenda.supported && (
                    <Button
                      variant="secondary"
                      disabled={pending}
                      onClick={() => setAddingDaysOff("auto")}
                    >
                      {moduleI18n.t("timetable:month.holidays")}
                    </Button>
                  )}
                  <CreateButton disabled={pending} onClick={() => setAddingDaysOff("manual")}>
                    {moduleI18n.t("timetable:daysOff.title")}
                  </CreateButton>
                </>
              )}
              {!locked && calendarAction && (
                <Button
                  variant="secondary"
                  disabled={pending || !phases.length}
                  onClick={() => setGenerating(true)}
                >
                  {weekDates.length
                    ? moduleI18n.t("timetable:copy.recalculateWeeksFromTheCycle")
                    : moduleI18n.t("timetable:copy.createWeeksFromTheCycle")}
                </Button>
              )}
            </div>
            <section
              className="visual-calendar"
              aria-busy={pending}
              aria-label={moduleI18n.t("timetable:copy.daysOfTheMonth")}
            >
              <div className="visual-calendar-row visual-calendar-labels" aria-hidden="true">
                <span>{moduleI18n.t("timetable:month.week")}</span>
                {weekdayLabels.map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </div>
              {pending && (
                <span className="sr-only" role="status">
                  {moduleI18n.t("timetable:copy.loadingTheTeachingCalendar")}
                </span>
              )}
              {mondays.map((start) => {
                if (pending)
                  return (
                    <div className="visual-calendar-row" key={start} aria-hidden="true">
                      <div className="visual-calendar-week">
                        <Skeleton />
                        <Skeleton />
                      </div>
                      {weekdayLabels.map((_, index) => (
                        <div className="visual-calendar-day" key={addDays(start, index)}>
                          <strong>{Number(addDays(start, index).slice(8))}</strong>
                          <Skeleton grouped />
                        </div>
                      ))}
                    </div>
                  );
                const row = weekDates.find((week) => week.week_starts_on === start);
                const weekCode = code(weekId(start));
                const status = row?.is_override
                  ? moduleI18n.t("timetable:copy.manualException")
                  : row
                    ? moduleI18n.t("timetable:copy.savedWeek")
                    : moduleI18n.t("timetable:copy.cyclePreview");
                const weekName = moduleI18n.t("timetable:loads.week", { code: weekCode });
                const weekMark = row?.is_override ? (
                  <Pencil aria-hidden="true" size={14} />
                ) : !row ? (
                  <Eye aria-hidden="true" size={14} />
                ) : null;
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
                          title={status}
                          aria-label={moduleI18n.t("timetable:copy.editCalendarWeek", {
                            code: weekCode,
                            date: dateLabel(start),
                          })}
                          onClick={() => setEditing({ kind: "week", date: start })}
                        >
                          {weekMark}
                          {weekCode}
                        </NavigationButton>
                      ) : (
                        <Tooltip label={status}>
                          <strong>
                            {weekMark}
                            <span className="sr-only">{weekName}</span>
                            <span aria-hidden="true">{weekCode}</span>
                          </strong>
                        </Tooltip>
                      )}
                      <span className="sr-only">{status}</span>
                    </div>
                    {weekdayLabels.map((_, index) => {
                      const day = addDays(start, index);
                      const record = daysByDate.get(day);
                      const term = agenda.suggestions.get(day);
                      const proposed =
                        term &&
                        moduleI18n.t("timetable:month.suggestion", {
                          reason: moduleI18n.t(`timetable:terms.${term}`),
                        });
                      const teaching = record ? !!record.is_teaching_day : index < 5;
                      const outside =
                        !!year && (day < String(year.starts_on) || day >= String(year.ends_on));
                      const description = moduleI18n.t("timetable:copy.label2", {
                        value0: dateLabel(day),
                        value1: teaching
                          ? moduleI18n.t("timetable:copy.teaching")
                          : moduleI18n.t("timetable:copy.noTeachingInline"),
                        value2: record?.reason
                          ? `, ${record.reason}`
                          : proposed
                            ? `, ${proposed}`
                            : "",
                      });
                      return (
                        <Tooltip key={day} label={description}>
                          <button
                            type="button"
                            className="visual-calendar-day focus-visible:outline-2 focus-visible:outline-(--color-ring) enabled:hover:bg-(--color-surface-hover)"
                            data-outside={!day.startsWith(month) || outside}
                            data-off={!teaching}
                            data-exception={record ? (teaching ? "teaching" : "off") : undefined}
                            data-suggestion={term || undefined}
                            aria-current={day === current ? "date" : undefined}
                            disabled={locked || outside}
                            aria-label={description}
                            onClick={() => setEditing({ kind: "day", date: day })}
                          >
                            <strong>{Number(day.slice(8))}</strong>
                          </button>
                        </Tooltip>
                      );
                    })}
                  </div>
                );
              })}
            </section>
          </div>
          {pending ? <Skeleton /> : <MonthAgenda {...agenda} locked={locked} />}
        </div>
      </Panel>
      <CalendarBatchHistory planId={String(plan.id)} locked={locked} />
      {addingDaysOff && year && !locked && (
        <DaysOffForm
          initialMode={addingDaysOff}
          month={month}
          plan={plan}
          days={days}
          year={year}
          onClose={() => setAddingDaysOff(null)}
          onSaved={(date) => {
            setMonth(date.slice(0, 7));
            setAddingDaysOff(null);
          }}
        />
      )}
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
