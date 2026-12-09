import type { Row } from "@bod/core";

import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  RecordDialog,
  removeRow,
  request,
  resourcePath,
  StepProgress,
  useTranslation as useModuleTranslation,
} from "@bod/core";
import { useState } from "react";

import { clockMinutes, clockTime } from "../../../grid/bell-schedule";
import { useBellSchedule } from "../useBellSchedule";

export function BellSchedule({ grid, readOnly = false }: { grid: Row; readOnly?: boolean }) {
  useModuleTranslation("timetable");
  const [review, setReview] = useState(false);
  const {
    dirty,
    closeBuild,
    resource,
    refresh,
    confirm,
    query,
    slots,
    building,
    setBuilding,
    started,
    start,
    setStart,
    count,
    setCount,
    duration,
    setDuration,
    pause,
    setPause,
    longPause,
    setLongPause,
    longAfter,
    setLongAfter,
    editor,
    setEditor,
    preview,
    previewError,
    create,
    add,
  } = useBellSchedule({ grid, readOnly });
  if (query.isPending)
    return <LoadingState>{moduleI18n.t("timetable:copy.loadingTheBellSchedule")}</LoadingState>;
  if (query.isError) return <ErrorState error={query.error} />;
  return (
    <section className="ui-stack">
      <Panel as="div" className="ui-stack">
        <PanelHeader
          title={moduleI18n.t("timetable:copy.theSchoolDay")}
          description={moduleI18n.t("timetable:copy.lessonsAndBreaksInOrderThisBell")}
        />
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            {(!slots.length || started) && (
              <Button
                onClick={() => {
                  setReview(started);
                  setBuilding(true);
                  create.reset();
                }}
              >
                {started
                  ? moduleI18n.t("timetable:copy.finishCreatingTheDay")
                  : moduleI18n.t("timetable:copy.prepareTheWholeDay")}
              </Button>
            )}
            <Button variant="secondary" disabled={started} onClick={add}>
              {moduleI18n.t("timetable:copy.addOnePeriod")}
            </Button>
          </div>
        )}
      </Panel>
      {!slots.length ? (
        <EmptyState title={moduleI18n.t("timetable:copy.theBellScheduleIsNotSetUp")}>
          {moduleI18n.t("timetable:copy.chooseTheStartTimeNumberOfPeriods")}
        </EmptyState>
      ) : (
        <ol className="space-y-2">
          {slots.map((slot, index) => {
            const gap =
              index > 0
                ? clockMinutes(String(slot.start_time)) -
                  clockMinutes(String(slots[index - 1]?.end_time))
                : 0;
            return (
              <li key={String(slot.id)}>
                <Panel as="div" className="ui-stack">
                  {gap > 0 && (
                    <p className="text-sm text-(--color-muted-foreground)">
                      {moduleI18n.t("timetable:copy.break")}
                      {gap} {moduleI18n.t("timetable:copy.min")}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-5">
                      <span className="flex size-11 items-center justify-center rounded-full bg-(--color-surface-200) font-semibold">
                        {String(slot.position)}
                        {"."}
                      </span>
                      <div>
                        <p className="font-semibold tabular-nums">
                          {String(slot.start_time).slice(0, 5)} {" –"}{" "}
                          {String(slot.end_time).slice(0, 5)}
                        </p>
                        <p className="mt-1 text-sm text-(--color-muted-foreground)">
                          {clockMinutes(String(slot.end_time)) -
                            clockMinutes(String(slot.start_time))}{" "}
                          {moduleI18n.t("timetable:copy.minutesOfTeaching")}
                        </p>
                      </div>
                    </div>
                    {!readOnly && (
                      <div className="flex gap-2">
                        <Button
                          variant="secondary"
                          onClick={() => setEditor({ row: slot, initial: slot })}
                        >
                          {moduleI18n.t("timetable:copy.editTime")}
                        </Button>
                        <Button
                          tone="danger"
                          variant="secondary"
                          onClick={() =>
                            confirm({
                              title: moduleI18n.t("timetable:copy.removeThisPeriod"),
                              description: moduleI18n.t(
                                "timetable:copy.thePeriodWillBeRemovedFromThe",
                              ),
                              confirmLabel: moduleI18n.t("timetable:copy.remove"),
                              destructive: true,
                              onConfirm: async () => {
                                await removeRow(resource, slot);
                                await refresh();
                              },
                            })
                          }
                        >
                          {moduleI18n.t("timetable:copy.remove2")}
                        </Button>
                      </div>
                    )}
                  </div>
                </Panel>
              </li>
            );
          })}
        </ol>
      )}
      <Dialog
        open={building}
        title={moduleI18n.t("timetable:copy.prepareAWholeSchoolDay")}
        description={moduleI18n.t("timetable:copy.setTheUsualDailyScheduleCheckThe")}
        onClose={closeBuild}
        busy={create.isPending}
      >
        <div className="mt-5 space-y-5">
          <StepProgress
            steps={[
              moduleI18n.t("timetable:copy.configureDay"),
              moduleI18n.t("timetable:copy.reviewTheBellSchedule"),
            ]}
            current={review || started ? 1 : 0}
          />
          {!review && !started && (
            <fieldset
              disabled={create.isPending || started}
              className="grid gap-(--section-gap) sm:grid-cols-2"
            >
              <Input
                label={moduleI18n.t("timetable:copy.teachingStarts")}
                type="time"
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
              <Input
                label={moduleI18n.t("timetable:copy.lessonCount")}
                type="number"
                min={1}
                max={12}
                value={count}
                onChange={(event) => setCount(Number(event.target.value))}
              />
              <Input
                label={moduleI18n.t("timetable:copy.periodLengthMinutes")}
                type="number"
                min={15}
                max={180}
                value={duration}
                onChange={(event) => setDuration(Number(event.target.value))}
              />
              <Input
                label={moduleI18n.t("timetable:copy.regularBreakMinutes")}
                type="number"
                min={0}
                max={90}
                value={pause}
                onChange={(event) => setPause(Number(event.target.value))}
              />
              <Input
                label={moduleI18n.t("timetable:copy.longBreakAfterPeriod")}
                type="number"
                min={0}
                max={count}
                value={longAfter}
                description={moduleI18n.t("timetable:copy.zeroMeansNoLongBreak")}
                onChange={(event) => setLongAfter(Number(event.target.value))}
              />
              <Input
                label={moduleI18n.t("timetable:copy.longBreakMinutes")}
                type="number"
                min={0}
                max={120}
                value={longPause}
                onChange={(event) => setLongPause(Number(event.target.value))}
              />
            </fieldset>
          )}
          <Panel as="div">
            <h4 className="font-semibold">{moduleI18n.t("timetable:copy.dayPreview")}</h4>
            <ol className="mt-3 grid gap-2 sm:grid-cols-2">
              {preview.map((row) => (
                <li key={row.position} className="text-sm tabular-nums">
                  {row.position}
                  {moduleI18n.t("timetable:copy.period")}
                  {row.start_time.slice(0, 5)}
                  {"–"}
                  {row.end_time.slice(0, 5)}
                </li>
              ))}
            </ol>
            {previewError && (
              <p role="alert" className="mt-2 text-sm text-(--color-destructive)">
                {previewError}
              </p>
            )}
          </Panel>
          {create.isError && (
            <ErrorState
              title={moduleI18n.t("timetable:copy.theDayCouldNotBeCompletedSaved")}
              error={create.error}
            />
          )}
          <FormActions
            onCancel={closeBuild}
            cancelLabel={started ? moduleI18n.t("timetable:copy.close") : undefined}
            dirty={dirty}
            onBack={review && !started ? () => setReview(false) : undefined}
            backLabel={moduleI18n.t("timetable:copy.backToSettings")}
            disabled={!!previewError}
            pending={create.isPending}
            onSubmit={() => (review || started ? create.mutate() : setReview(true))}
            submitLabel={
              started
                ? moduleI18n.t("timetable:copy.finishSaving")
                : review
                  ? moduleI18n.t("timetable:copy.useThisBellSchedule")
                  : moduleI18n.t("timetable:copy.reviewTheBellSchedule")
            }
          />
        </div>
      </Dialog>
      {editor && (
        <RecordDialog
          title={
            editor.row
              ? moduleI18n.t("timetable:copy.editPeriod")
              : moduleI18n.t("timetable:copy.addATeachingPeriod")
          }
          fields={[
            {
              name: "start_time",
              label: moduleI18n.t("timetable:copy.periodStarts"),
              type: "time",
              required: true,
              nullable: false,
            },
            {
              name: "end_time",
              label: moduleI18n.t("timetable:copy.periodEnds"),
              type: "time",
              required: true,
              nullable: false,
            },
          ]}
          initial={editor.initial}
          editing={!!editor.row}
          useScopeDefaults={false}
          onClose={() => setEditor(null)}
          onSave={async (body) => {
            const begins = clockMinutes(String(body.start_time)),
              ends = clockMinutes(String(body.end_time));
            if (ends <= begins)
              throw new Error(moduleI18n.t("timetable:copy.thePeriodMustEndAfterItStarts"));
            if (
              slots.some(
                (slot) =>
                  slot.id !== editor.row?.id &&
                  begins < clockMinutes(String(slot.end_time)) &&
                  clockMinutes(String(slot.start_time)) < ends,
              )
            )
              throw new Error(moduleI18n.t("timetable:copy.theTimeOverlapsAnotherPeriod"));
            const values = { start_time: clockTime(begins), end_time: clockTime(ends) };
            if (editor.row && resource.parsePatch)
              await request("PATCH", resourcePath(resource, editor.row), {
                body: resource.parsePatch(values),
              });
            else
              await request("POST", resource.path, {
                body: resource.parseCreate({
                  ...values,
                  time_grid_id: grid.id,
                  position: editor.initial.position,
                }),
              });
            await refresh();
            setEditor(null);
          }}
        />
      )}
    </section>
  );
}
