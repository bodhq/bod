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
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordDialog,
  RecordRow,
  Stack,
  SupportingText,
  useTranslation,
} from "@bod/core";
import { ArrowRight, CalendarDays, CalendarSync } from "lucide-react";
import { useState } from "react";

import { cyclePhases } from "../cycle";
import { type CycleSequenceOptions, useCycleSequence } from "../hooks/useCycleSequence";
import { CyclePhaseTrack } from "./CyclePhaseTrack";
import { CyclePreview } from "./CyclePreview";

export function CycleSequenceEditor(props: CycleSequenceOptions) {
  const { steps, onSaved } = props;
  const { t } = useTranslation("timetable");
  const [editing, setEditing] = useState(false);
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
  const showEditor = !locked && (editing || !valid || dirty);
  if (studio.query.isPending)
    return <LoadingState layout="detail">{t("priority.loading")}</LoadingState>;
  if (studio.query.isError)
    return <ErrorState error={studio.query.error} onRetry={studio.query.refetch} />;
  const startDate = (
    <>
      <div className="cycle-anchor">
        <DatePicker
          label={moduleI18n.t("timetable:copy.firstMondayOfTheCycle")}
          required
          value={anchor}
          disabled={locked || save.isPending || studio.prepare.isPending}
          onChange={(value) => {
            setAnchor(value);
            setSaved(false);
          }}
        />
      </div>
      {(!anchor || monday(anchor) !== anchor) && (
        <SupportingText tone="warning" role="alert">
          {t(anchor ? "copy.chooseAMondayTheSelectedDateIs" : "cycle.missingMonday")}
        </SupportingText>
      )}
    </>
  );
  if (studio.quickStart && !locked)
    return (
      <section className="ui-stack">
        <PanelHeader
          variant="page"
          title={t("planner.step.cycle")}
          description={t("cycle.startHint")}
        />
        <div className="ui-stack">
          <Panel stack>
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
            <CyclePreview
              embedded
              model={{
                anchor,
                dirty: true,
                valid: !!anchor && monday(anchor) === anchor,
                phases: studio.patternCodes.map((code) => ({
                  key: code,
                  weekId: code,
                  duration: 1,
                })),
                code: (id) => id,
              }}
            />

            <div className="page-actions">
              <Button
                disabled={!anchor || monday(anchor) !== anchor}
                isLoading={studio.prepare.isPending}
                onClick={() => studio.prepare.mutate()}
              >
                {t("cycle.prepare")}
              </Button>
            </div>
            {studio.prepare.isError && (
              <ErrorState
                title={t("cycle.prepareError")}
                error={studio.prepare.error}
                onRetry={studio.reload}
              />
            )}
          </Panel>
        </div>
      </section>
    );
  return (
    <section className="ui-stack" aria-label={moduleI18n.t("timetable:copy.weekCycleDesigner")}>
      <CyclePreview
        model={studio}
        empty={!weeks.length}
        actions={
          weeks.length > 0 &&
          !locked &&
          !showEditor && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              {t("cycle.edit")}
            </Button>
          )
        }
      />
      {weeks.length > 0 && (
        <>
          {!positionsValid && draft === null && (
            <Stack>
              <SupportingText tone="warning" role="alert">
                {moduleI18n.t("timetable:copy.aStepIsMissingFromTheSaved")}
              </SupportingText>
              {!locked && (
                <Button variant="secondary" onClick={() => change(cyclePhases(steps))}>
                  {moduleI18n.t("timetable:copy.fixStepOrder")}
                </Button>
              )}
            </Stack>
          )}
          {showEditor && (
            <Panel stack>
              {startDate}
              <PanelHeader
                level="h3"
                title={t("cycle.sequenceTitle")}
                description={
                  studio.preset === "custom" && !locked ? t("copy.cycleOrder") : undefined
                }
              />
              <ChoiceGroup
                variant="filter"
                layout="scroll"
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
              {studio.preset === "custom" &&
                (phases.length ? (
                  <CyclePhaseTrack model={studio} />
                ) : (
                  <SupportingText role="alert" tone="warning">
                    {t("cycle.emptySteps")}
                  </SupportingText>
                ))}
              {studio.preset === "custom" && (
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
              {dirty && <SupportingText>{t("cycle.calendarHint")}</SupportingText>}
              <div className="page-actions">
                <Button
                  isLoading={save.isPending}
                  disabled={!valid || !dirty}
                  onClick={() => save.mutate(undefined, { onSuccess: () => setEditing(false) })}
                >
                  {t(onSaved ? "cycle.saveAndContinue" : "cycle.save")}
                </Button>
                {(editing || dirty) && (
                  <CancelButton
                    dirty={dirty}
                    disabled={studio.pending}
                    onClick={() => {
                      studio.resetSequence();
                      setEditing(false);
                    }}
                  />
                )}
              </div>
              {save.isError && (
                <ErrorState
                  title={moduleI18n.t("timetable:copy.theSequenceIsNotFullySavedYour")}
                  error={save.error}
                  onRetry={studio.reload}
                />
              )}
            </Panel>
          )}
          {saved && !dirty && (
            <p className="ui-page-inset" role="status">
              {moduleI18n.t("timetable:copy.theSequenceHasBeenSaved")}
            </p>
          )}
        </>
      )}
      <Panel stack>
        <PanelHeader
          title={t("cycle.weekTypes")}
          description={weeks.length === 1 && !locked ? t("cycle.secondHint") : undefined}
        />
        <PanelToolbar>
          {!locked && (
            <Button
              variant="secondary"
              disabled={studio.pending || (dirty && !valid)}
              onClick={() => setEditor({})}
            >
              {t(weeks.length === 1 ? "cycle.second" : "copy.newWeekType")}
            </Button>
          )}
        </PanelToolbar>
        {dirty && <SupportingText>{t("cycle.saveTypeHint")}</SupportingText>}
        <ul className="ui-plain-list">
          {weeks.map((week) => (
            <RecordRow
              key={String(week.id)}
              title={t("loads.week", { code: String(week.code) })}
              {...(!locked && !studio.pending && !(dirty && !valid)
                ? { open: { label: t("copy.editType"), onClick: () => setEditor({ row: week }) } }
                : {})}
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
      </Panel>

      {!showEditor && !locked && onSaved && (
        <div className="page-actions ui-page-inset">
          <NavigationButton size="default" onClick={onSaved}>
            {t("cycle.continueSetup")} <ArrowRight size={16} aria-hidden="true" />
          </NavigationButton>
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
