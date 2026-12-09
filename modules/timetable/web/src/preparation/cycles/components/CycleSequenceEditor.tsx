import type { Row } from "@bod/core";

import {
  Button,
  CancelButton,
  ChoiceGroup,
  DatePicker,
  EmptyState,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  monday,
  Panel,
  PanelHeader,
  RecordDialog,
  StepProgress,
  useTranslation,
} from "@bod/core";

import { cyclePhases } from "../cycle";
import { useCycleSequence } from "../useCycleSequence";
import { CyclePhaseTrack } from "./CyclePhaseTrack";
import { CyclePreview } from "./CyclePreview";

export function CycleSequenceEditor({
  plan,
  weeks: providedWeeks,
  steps,
  onDirtyChange,
  onSaved,
}: {
  plan: Row;
  weeks: Row[];
  steps: Row[];
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void;
}) {
  const { t } = useTranslation("timetable");
  const studio = useCycleSequence({ plan, weeks: providedWeeks, steps, onDirtyChange, onSaved });
  const weeks = studio.weeks;
  const {
    getResource,
    draft,
    setDraft,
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
  if (studio.quickStart && !locked)
    return (
      <Panel className="ui-stack">
        <PanelHeader title={t("cycle.startTitle")} description={t("cycle.startHint")} />
        <StepProgress steps={[t("cycle.step.pattern"), t("cycle.step.repeat")]} current={0} />
        <ChoiceGroup
          label={t("cycle.startTitle")}
          value={studio.pattern}
          onChange={studio.setPattern}
          disabled={studio.prepare.isPending}
          layout="list"
          options={[
            { value: "weekly", label: t("cycle.weekly") },
            { value: "alternating", label: t("cycle.alternating") },
          ]}
        />
        <Button isLoading={studio.prepare.isPending} onClick={() => studio.prepare.mutate()}>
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
      <Panel className="ui-stack">
        <PanelHeader
          eyebrow={moduleI18n.t("timetable:copy.schoolYearRhythm")}
          title={moduleI18n.t("timetable:copy.repeatingWeeks")}
          description={moduleI18n.t("timetable:copy.aWeekTypeIsOneTimetablePattern")}
        />
        {!locked && (
          <StepProgress steps={[t("cycle.step.pattern"), t("cycle.step.repeat")]} current={1} />
        )}
        <PanelHeader
          title={t("cycle.typesTitle")}
          level="h3"
          description={moduleI18n.t("timetable:copy.eachTypeHasItsOwnLessonsAnd")}
          actions={
            !locked && (
              <Button variant="secondary" disabled={save.isPending} onClick={() => setEditor({})}>
                {moduleI18n.t("timetable:copy.newWeekType")}
              </Button>
            )
          }
        />
        <div className="visual-cycle-types">
          {weeks.map((week, index) => (
            <article key={String(week.id)} className="visual-phase" data-tone={index % 3}>
              <strong className="text-3xl">{String(week.code)}</strong>
              <p className="mt-1 text-sm">
                {String(week.name ?? moduleI18n.t("timetable:copy.aSeparateTimetablePattern"))}
              </p>
              {!locked && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2 self-start"
                  onClick={() => setEditor({ row: week })}
                >
                  {moduleI18n.t("timetable:copy.editType")}
                </Button>
              )}
            </article>
          ))}
        </div>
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
              level="h3"
              title={t("cycle.sequenceTitle")}
              description={moduleI18n.t("timetable:copy.readFromLeftToRightTheCycle")}
            />
            {!locked && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={save.isPending}
                  onClick={() =>
                    change([
                      { key: crypto.randomUUID(), weekId: String(weeks[0]?.id), duration: 1 },
                    ])
                  }
                >
                  {moduleI18n.t("timetable:copy.everyWeek")}
                  {String(weeks[0]?.code)}
                </Button>
                {weeks.length > 1 && (
                  <Button
                    variant="secondary"
                    disabled={save.isPending}
                    onClick={() =>
                      change(
                        weeks.slice(0, 2).map((week) => ({
                          key: crypto.randomUUID(),
                          weekId: String(week.id),
                          duration: 1,
                        })),
                      )
                    }
                  >
                    {moduleI18n.t("timetable:copy.alternate")}
                    {String(weeks[0]?.code)} {" / "}
                    {String(weeks[1]?.code)}
                  </Button>
                )}
              </div>
            )}
            <CyclePhaseTrack model={studio} />
            {!locked && (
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
            <div className="flex flex-wrap items-end gap-4">
              <DatePicker
                label={moduleI18n.t("timetable:copy.firstMondayOfTheCycle")}
                required
                fieldWidth="standard"
                value={anchor}
                disabled={locked || save.isPending}
                onChange={(value) => {
                  setAnchor(value);
                  setSaved(false);
                }}
              />
              <p className="pb-2 text-sm text-(--color-muted-foreground)">
                {moduleI18n.t("timetable:copy.completeSequence")}
                {phases.reduce((sum, phase) => sum + phase.duration, 0)}{" "}
                {moduleI18n.t("timetable:copy.weeks")}
              </p>
            </div>
            {anchor && monday(anchor) !== anchor && (
              <p role="alert" className="text-sm text-(--color-warning)">
                {moduleI18n.t("timetable:copy.chooseAMondayTheSelectedDateIs")}
              </p>
            )}
            {!locked && (
              <p className="text-sm text-(--color-muted-foreground)">{t("cycle.calendarHint")}</p>
            )}
            {!locked && (
              <div className="flex flex-wrap gap-2">
                <Button
                  isLoading={save.isPending}
                  disabled={!valid || !dirty}
                  onClick={() => (!dirty && onSaved ? onSaved() : save.mutate())}
                >
                  {onSaved
                    ? t(dirty ? "cycle.saveAndContinue" : "cycle.continueGroups")
                    : t("cycle.save")}
                </Button>
                {dirty && (
                  <CancelButton
                    dirty
                    disabled={save.isPending}
                    onClick={() => {
                      setDraft(null);
                      setAnchor(String(plan.cycle_anchor_monday ?? ""));
                    }}
                  >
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
