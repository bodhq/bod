import {
  Button,
  CancelButton,
  ChoiceGroup,
  DatePicker,
  DisclosureSummary,
  EmptyState,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  monday,
  Panel,
  PanelHeader,
  RecordDialog,
  RecordRow,
  useTranslation,
} from "@bod/core";
import { CalendarDays, CalendarSync } from "lucide-react";

import { cyclePhases } from "../cycle";
import { type CycleSequenceOptions, useCycleSequence } from "../hooks/useCycleSequence";
import { CyclePhaseTrack } from "./CyclePhaseTrack";
import { CyclePreview } from "./CyclePreview";

export function CycleSequenceEditor(props: CycleSequenceOptions) {
  const { steps, onSaved } = props;
  const { t } = useTranslation("timetable");
  const studio = useCycleSequence(props);
  const weeks = studio.weeks;
  const {
    getResource,
    draft,
    anchor,
    setAnchor,
    editor,
    setEditor,
    saved,
    setSaved,
    phases,
    locked,
    positionsValid,
    valid,
    dirty,
    change,
    save,
  } = studio;
  if (studio.query.isPending) return <LoadingState>{t("priority.loading")}</LoadingState>;
  if (studio.query.isError)
    return <ErrorState error={studio.query.error} onRetry={studio.query.refetch} />;
  const startDate = (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <DatePicker
          label={moduleI18n.t("timetable:copy.firstMondayOfTheCycle")}
          required
          fieldWidth="standard"
          value={anchor}
          disabled={locked || save.isPending || studio.prepare.isPending}
          onChange={(value) => {
            setAnchor(value);
            setSaved(false);
          }}
        />
        {phases.length > 0 && (
          <p className="pb-2 text-sm text-(--color-muted-foreground)">
            {t("cycle.duration", {
              count: phases.reduce((sum, phase) => sum + phase.duration, 0),
            })}
          </p>
        )}
      </div>
      {anchor && monday(anchor) !== anchor && (
        <p role="alert" className="text-sm text-(--color-warning)">
          {moduleI18n.t("timetable:copy.chooseAMondayTheSelectedDateIs")}
        </p>
      )}
    </>
  );
  if (studio.quickStart && !locked)
    return (
      <Panel className="ui-stack">
        <PanelHeader title={t("cycle.startTitle")} description={t("cycle.startHint")} />
        <ChoiceGroup
          label={t("cycle.startTitle")}
          value={studio.pattern}
          onChange={studio.setPattern}
          disabled={studio.prepare.isPending}
          layout="methods"
          options={[
            {
              value: "weekly",
              label: t("cycle.weekly"),
              icon: <CalendarDays size={20} aria-hidden="true" />,
              description: t("cycle.weeklyHint"),
            },
            {
              value: "alternating",
              label: t("cycle.alternating"),
              icon: <CalendarSync size={20} aria-hidden="true" />,
              description: t("cycle.alternatingHint"),
            },
          ]}
        />
        {startDate}
        <Button
          disabled={!anchor || monday(anchor) !== anchor}
          isLoading={studio.prepare.isPending}
          onClick={() => studio.prepare.mutate()}
        >
          {t("cycle.prepare")}
        </Button>
        {studio.prepare.isError && (
          <ErrorState
            title={t("cycle.prepareError")}
            error={studio.prepare.error}
            onRetry={studio.reload}
          />
        )}
      </Panel>
    );
  return (
    <section className="ui-stack" aria-label={moduleI18n.t("timetable:copy.weekCycleDesigner")}>
      <details open={!weeks.length}>
        <DisclosureSummary>
          {weeks.length
            ? t("cycle.types", { codes: weeks.map((week) => week.code).join(", ") })
            : t("copy.repeatingWeeks")}
        </DisclosureSummary>
        <Panel className="ui-stack">
          <PanelHeader
            title={moduleI18n.t("timetable:copy.repeatingWeeks")}
            description={moduleI18n.t("timetable:copy.aWeekTypeIsOneTimetablePattern")}
            actions={
              !locked && (
                <Button variant="secondary" disabled={save.isPending} onClick={() => setEditor({})}>
                  {moduleI18n.t("timetable:copy.newWeekType")}
                </Button>
              )
            }
          />
          <ul className="ui-plain-list">
            {weeks.map((week) => (
              <RecordRow
                key={String(week.id)}
                title={t("loads.week", { code: String(week.code) })}
                actions={
                  !locked && (
                    <Button variant="secondary" size="sm" onClick={() => setEditor({ row: week })}>
                      {moduleI18n.t("timetable:copy.editType")}
                    </Button>
                  )
                }
              >
                {week.name && week.name !== t("loads.week", { code: String(week.code) }) ? (
                  <p>{String(week.name)}</p>
                ) : null}
              </RecordRow>
            ))}
          </ul>
          {!weeks.length && (
            <EmptyState title={moduleI18n.t("timetable:copy.startWithOneWeekType")}>
              {moduleI18n.t("timetable:copy.nameItAForExampleAddAnother")}
            </EmptyState>
          )}
          {locked && (
            <p className="text-sm text-(--color-muted-foreground)">
              {moduleI18n.t("timetable:copy.thePlanIsLockedTheCycleIs")}
            </p>
          )}
        </Panel>
      </details>
      {weeks.length > 0 && (
        <div className="grid items-start gap-(--section-gap) xl:grid-cols-[minmax(0,1fr)_280px]">
          <Panel className="ui-stack min-w-0">
            {!positionsValid && draft === null && (
              <div className="ui-stack">
                <p role="alert" className="text-sm text-(--color-warning)">
                  {moduleI18n.t("timetable:copy.aStepIsMissingFromTheSaved")}
                </p>
                {!locked && (
                  <Button variant="secondary" onClick={() => change(cyclePhases(steps))}>
                    {moduleI18n.t("timetable:copy.fixStepOrder")}
                  </Button>
                )}
              </div>
            )}
            <PanelHeader
              title={t("cycle.sequenceTitle")}
              description={
                studio.preset === "custom" ? t("copy.readFromLeftToRightTheCycle") : undefined
              }
            />
            <ChoiceGroup
              variant="filter"
              layout="wrap"
              label={t("cycle.sequenceTitle")}
              disabled={locked || studio.pending}
              value={studio.preset}
              onChange={studio.choosePreset}
              options={[
                { value: "weekly", label: t("cycle.same", { code: String(weeks[0]?.code) }) },
                ...(weeks.length > 1
                  ? [
                      {
                        value: "alternating",
                        label: t("cycle.rotate", {
                          first: String(weeks[0]?.code),
                          second: String(weeks[1]?.code),
                        }),
                      },
                    ]
                  : []),
                { value: "custom", label: t("cycle.custom") },
              ]}
            />
            {studio.preset === "custom" && <CyclePhaseTrack model={studio} />}
            {!locked && studio.preset === "custom" && (
              <Button
                variant="secondary"
                className="self-start"
                disabled={save.isPending}
                onClick={() =>
                  change([
                    ...phases,
                    { key: crypto.randomUUID(), weekId: String(weeks[0]?.id), duration: 1 },
                  ])
                }
              >
                {moduleI18n.t("timetable:copy.addAnotherStep")}
              </Button>
            )}
            {startDate}
            {!locked && (
              <p className="text-sm text-(--color-muted-foreground)">{t("cycle.calendarHint")}</p>
            )}
            {!locked && (
              <div className="flex flex-wrap gap-2">
                <Button
                  isLoading={save.isPending}
                  disabled={!valid || (!dirty && !onSaved)}
                  onClick={() => (!dirty && onSaved ? onSaved() : save.mutate())}
                >
                  {onSaved
                    ? t(dirty ? "cycle.saveAndContinue" : "cycle.continueSetup")
                    : t("cycle.save")}
                </Button>
                {dirty && (
                  <CancelButton dirty disabled={save.isPending} onClick={studio.resetSequence}>
                    {moduleI18n.t("timetable:copy.discardChanges")}
                  </CancelButton>
                )}
              </div>
            )}
            {save.isError && (
              <ErrorState
                title={moduleI18n.t("timetable:copy.theSequenceIsNotFullySavedYour")}
                error={save.error}
                onRetry={studio.reload}
              />
            )}
            {saved && <p role="status">{moduleI18n.t("timetable:copy.theSequenceHasBeenSaved")}</p>}
          </Panel>
          <CyclePreview model={studio} />
        </div>
      )}
      {editor && (
        <RecordDialog
          title={
            editor.row
              ? moduleI18n.t("timetable:copy.editWeekType")
              : moduleI18n.t("timetable:copy.newWeekType2")
          }
          editing={!!editor.row}
          initial={
            editor.row ?? {
              position: Math.max(0, ...weeks.map((week) => Number(week.position))) + 1,
            }
          }
          fields={getResource("teaching_cycle_weeks").fields.filter(
            (field) => field.name !== "teaching_plan_id",
          )}
          busy={studio.weekSave.isPending}
          onClose={() => setEditor(null)}
          onSave={(body) => studio.weekSave.mutateAsync({ body, row: editor.row })}
        />
      )}
    </section>
  );
}
