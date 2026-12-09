import type { Row } from "@bod/core";

import {
  AsyncList,
  Button,
  DataRow,
  DetailSection,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  Input,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  queryContent,
  RecordDialog,
  RowActions,
  removeRow,
  request,
  resourcePath,
  StepProgress,
  useTranslation as useModuleTranslation,
  ValueText,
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
  const state = queryContent(query);
  return (
    <section className="ui-stack">
      <Panel as="div" className="ui-stack">
        <PanelHeader
          title={moduleI18n.t("timetable:copy.theSchoolDay")}
          description={moduleI18n.t("timetable:copy.lessonsAndBreaksInOrderThisBell")}
        />
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            {query.isSuccess && (!slots.length || started) && (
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
            <Button variant="secondary" disabled={started || !query.isSuccess} onClick={add}>
              {moduleI18n.t("timetable:copy.addOnePeriod")}
            </Button>
          </div>
        )}
        <AsyncList
          state={state.status === "ready" ? { ...state, data: slots } : state}
          onRetry={query.refetch}
          label={moduleI18n.t("timetable:copy.theSchoolDay")}
          className="ui-plain-list"
          loadingCount={6}
          getKey={(slot) => String(slot.id)}
          empty={
            <EmptyState title={moduleI18n.t("timetable:copy.theBellScheduleIsNotSetUp")}>
              {moduleI18n.t("timetable:copy.chooseTheStartTimeNumberOfPeriods")}
            </EmptyState>
          }
        >
          {(value) => (
            <DataRow
              value={value}
              title={(slot) =>
                `${slot.position}. ${String(slot.start_time).slice(0, 5)}–${String(slot.end_time).slice(0, 5)}`
              }
              fields={[
                {
                  key: "duration",
                  render: (slot) => (
                    <ValueText>
                      {clockMinutes(String(slot.end_time)) - clockMinutes(String(slot.start_time))}{" "}
                      {moduleI18n.t("timetable:copy.minutesOfTeaching")}
                    </ValueText>
                  ),
                },
                {
                  key: "break",
                  render: (slot) => {
                    const index = slots.findIndex((row) => row.id === slot.id);
                    const previous = slots[index - 1];
                    const gap = previous
                      ? clockMinutes(String(slot.start_time)) -
                        clockMinutes(String(previous.end_time))
                      : 0;
                    return gap > 0 ? (
                      <ValueText>
                        {moduleI18n.t("timetable:copy.break")} {gap}{" "}
                        {moduleI18n.t("timetable:copy.min")}
                      </ValueText>
                    ) : null;
                  },
                },
              ]}
              actions={
                readOnly
                  ? undefined
                  : (slot) => (
                      <RowActions
                        label={String(slot.position)}
                        primary={{
                          label: moduleI18n.t("timetable:copy.editTime"),
                          onClick: () => setEditor({ row: slot, initial: slot }),
                        }}
                        actions={[
                          {
                            label: moduleI18n.t("timetable:copy.remove2"),
                            tone: "danger",
                            onClick: () =>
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
                              }),
                          },
                        ]}
                      />
                    )
              }
            />
          )}
        </AsyncList>
      </Panel>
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
            <fieldset disabled={create.isPending || started} className="ui-form-grid">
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
          <DetailSection title={moduleI18n.t("timetable:copy.dayPreview")}>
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
          </DetailSection>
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
