import type { Row } from "@bod/core";
import type { ReactNode } from "react";

import {
  ActionList,
  AsyncList,
  Button,
  CreateButton,
  DetailSection,
  EmptyState,
  ErrorState,
  FormActions,
  FormGrid,
  Input,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  PanelToolbar,
  queryContent,
  RecordDialog,
  RecordRow,
  RowActions,
  request,
  resourcePath,
  Select,
  StepProgress,
  SupportingText,
  TaskPage,
  TimePicker,
  useTranslation as useModuleTranslation,
  useRemoveRecord,
} from "@bod/core";
import { Clock, ListPlus } from "lucide-react";
import { useState } from "react";

import { bellDayLimits, clockMinutes, clockTime } from "../../../grid/bell-schedule";
import { PeriodMarker } from "../../../grid/components/PeriodMarker";
import { BellDay } from "../components/BellDay";
import { useBellSchedule } from "../hooks/useBellSchedule";

function BellPeriod({ slot, next, children }: { slot: Row; next?: Row; children?: ReactNode }) {
  const { t } = useModuleTranslation("timetable");
  const start = String(slot.start_time);
  const end = String(slot.end_time);
  const duration = clockMinutes(end) - clockMinutes(start);
  const gap = next ? clockMinutes(String(next.start_time)) - clockMinutes(end) : 0;
  return (
    <li>
      <div className="timetable-agenda-time">
        <PeriodMarker position={Number(slot.position)} />
        <span className="timetable-agenda-time-range">
          <time>{start.slice(0, 5)}</time>
          <span aria-hidden="true">–</span>
          <time>{end.slice(0, 5)}</time>
        </span>
      </div>
      <div className="timetable-agenda-cell bell-facts">
        <div className="ui-stack" data-compact>
          <strong className="timetable-lesson-name">
            {t("copy.periodDuration", { count: duration })}
          </strong>
          {gap > 0 && <SupportingText>{t("copy.breakAfter", { count: gap })}</SupportingText>}
        </div>
        {children}
      </div>
    </li>
  );
}

export function BellSchedule({ grid, readOnly = false }: { grid: Row; readOnly?: boolean }) {
  const { t } = useModuleTranslation("timetable");
  const [review, setReview] = useState(false);
  const removeRecord = useRemoveRecord();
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
  const breakPositions = Array.from(
    {
      length:
        Number.isInteger(count) && count > 1 && count <= bellDayLimits.count.max ? count - 1 : 0,
    },
    (_, i) => i + 1,
  );
  return (
    <section className="ui-stack">
      <Panel as="div" stack>
        <PanelHeader title={t("bells.lessons")} />
        <PanelToolbar>
          {!readOnly &&
            query.isSuccess &&
            !!slots.length &&
            (started ? (
              <Button
                onClick={() => {
                  setReview(true);
                  setBuilding(true);
                  create.reset();
                }}
              >
                {t("copy.finishCreatingTheDay")}
              </Button>
            ) : (
              <CreateButton variant="secondary" onClick={add}>
                {t("copy.addOnePeriod")}
              </CreateButton>
            ))}
        </PanelToolbar>
        {query.isSuccess && slots.length > 0 && <BellDay slots={slots} />}
        <div className="timetable-board" data-workspace>
          <div className="bell-agenda">
            <AsyncList
              state={state.status === "ready" ? { ...state, data: slots } : state}
              onRetry={query.refetch}
              label={moduleI18n.t("timetable:copy.theSchoolDay")}
              className="timetable-agenda"
              loadingCount={6}
              getKey={(slot) => String(slot.id)}
              empty={
                readOnly ? (
                  <EmptyState title={t("copy.theBellScheduleIsNotSetUp")} />
                ) : (
                  <ActionList
                    label={t("copy.theSchoolDay")}
                    options={[
                      {
                        value: "day",
                        icon: <Clock size={20} aria-hidden="true" />,
                        label: t("copy.prepareTheWholeDay"),
                        description: t("copy.chooseTheStartTimeNumberOfPeriods"),
                      },
                      {
                        value: "period",
                        icon: <ListPlus size={20} aria-hidden="true" />,
                        label: t("copy.addOnePeriod"),
                        description: t("copy.singlePeriodHint"),
                        disabled: started,
                      },
                    ]}
                    onSelect={(value) => {
                      if (value === "period") return add();
                      setReview(started);
                      setBuilding(true);
                      create.reset();
                    }}
                  />
                )
              }
            >
              {(value) => {
                if (value.status === "loading") return <RecordRow pending />;
                const slot = value.data;
                return (
                  <BellPeriod slot={slot} next={slots[slots.indexOf(slot) + 1]}>
                    {!readOnly && (
                      <RowActions
                        label={t("copy.period4", { value0: String(slot.position) })}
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
                                feedback: "removed",
                                onConfirm: async () => {
                                  await removeRecord(resource, slot);
                                },
                              }),
                          },
                        ]}
                      />
                    )}
                  </BellPeriod>
                );
              }}
            </AsyncList>
          </div>
        </div>
      </Panel>
      <TaskPage
        open={building}
        contentKey={review ? "review" : "edit"}
        title={moduleI18n.t("timetable:copy.prepareAWholeSchoolDay")}
        description={moduleI18n.t("timetable:copy.setTheUsualDailyScheduleCheckThe")}
        onClose={closeBuild}
        busy={create.isPending}
      >
        <div className="ui-stack">
          <StepProgress
            steps={[
              moduleI18n.t("timetable:copy.configureDay"),
              moduleI18n.t("timetable:copy.reviewTheBellSchedule"),
            ]}
            current={review || started ? 1 : 0}
          />
          {!review && !started && (
            <>
              <DetailSection title={t("bells.lessons")}>
                <FormGrid as="fieldset" disabled={create.isPending || started}>
                  <TimePicker
                    label={moduleI18n.t("timetable:copy.teachingStarts")}
                    required
                    value={start}
                    onChange={setStart}
                  />
                  <Input
                    label={moduleI18n.t("timetable:copy.lessonCount")}
                    type="number"
                    {...bellDayLimits.count}
                    value={Number.isFinite(count) ? count : ""}
                    onChange={(event) => setCount(event.currentTarget.valueAsNumber)}
                  />
                  <Input
                    label={moduleI18n.t("timetable:copy.periodLengthMinutes")}
                    type="number"
                    {...bellDayLimits.duration}
                    value={Number.isFinite(duration) ? duration : ""}
                    onChange={(event) => setDuration(event.currentTarget.valueAsNumber)}
                  />
                </FormGrid>
              </DetailSection>
              <DetailSection title={t("bells.breaks")}>
                <FormGrid as="fieldset" disabled={create.isPending || started}>
                  <Input
                    label={moduleI18n.t("timetable:copy.regularBreakMinutes")}
                    type="number"
                    {...bellDayLimits.pause}
                    disabled={count === 1}
                    value={Number.isFinite(pause) ? pause : ""}
                    onChange={(event) => setPause(event.currentTarget.valueAsNumber)}
                  />
                  <Select
                    label={t("copy.longBreakAfterPeriod")}
                    disabled={!breakPositions.length}
                    value={String(longAfter)}
                    onValueChange={(value) => setLongAfter(Number(value))}
                  >
                    <option value="0">{t("bells.noLongBreak")}</option>
                    {breakPositions.map((position) => (
                      <option value={String(position)} key={position}>
                        {t("copy.period4", { value0: String(position) })}
                      </option>
                    ))}
                  </Select>
                  <Input
                    label={moduleI18n.t("timetable:copy.longBreakMinutes")}
                    type="number"
                    {...bellDayLimits.longPause}
                    disabled={!longAfter}
                    value={Number.isFinite(longPause) ? longPause : ""}
                    onChange={(event) => setLongPause(event.currentTarget.valueAsNumber)}
                  />
                </FormGrid>
              </DetailSection>
            </>
          )}
          {preview.length > 0 && (
            <div role="status">
              <BellDay slots={preview} summaryOnly={review || started} />
            </div>
          )}
          {(review || started) && (
            <DetailSection title={t("copy.dayPreview")}>
              <div className="timetable-board" data-workspace>
                <div className="bell-agenda">
                  <ol className="timetable-agenda">
                    {preview.map((row, index) => (
                      <BellPeriod key={row.position} slot={row} next={preview[index + 1]} />
                    ))}
                  </ol>
                </div>
              </div>
            </DetailSection>
          )}
          {previewError && (
            <SupportingText role="alert" tone="warning">
              {previewError}
            </SupportingText>
          )}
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
      </TaskPage>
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
