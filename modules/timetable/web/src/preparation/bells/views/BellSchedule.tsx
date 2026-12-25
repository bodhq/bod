import type { Row } from "@bod/core";
import type { ReactNode } from "react";

import {
  ActionList,
  AsyncList,
  Button,
  DetailSection,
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
  request,
  resourcePath,
  Skeleton,
  StepProgress,
  TaskPage,
  TimePicker,
  useTranslation as useModuleTranslation,
  useRemoveRecord,
} from "@bod/core";
import { Clock, ListPlus } from "lucide-react";
import { useState } from "react";

import { clockMinutes, clockTime } from "../../../grid/bell-schedule";
import { useBellSchedule } from "../hooks/useBellSchedule";

function BellPeriod({ slot, next, children }: { slot: Row; next?: Row; children?: ReactNode }) {
  const { t } = useModuleTranslation("timetable");
  const start = String(slot.start_time);
  const end = String(slot.end_time);
  const duration = clockMinutes(end) - clockMinutes(start);
  const gap = next ? clockMinutes(String(next.start_time)) - clockMinutes(end) : 0;
  return (
    <li className="bell-period">
      <strong>{t("copy.period4", { value0: String(slot.position) })}</strong>
      <span>{t("review.timeRange", { from: start.slice(0, 5), to: end.slice(0, 5) })}</span>
      <span>{t("copy.periodDuration", { count: duration })}</span>
      <span>{gap > 0 ? t("copy.breakAfter", { count: gap }) : null}</span>
      {children}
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
  return (
    <section className="ui-stack">
      <Panel as="div" className="ui-stack">
        <PanelHeader
          variant="page"
          title={t("copy.theSchoolDay")}
          description={
            slots.length
              ? t("copy.daySummary", {
                  count: slots.length,
                  from: String(slots[0]?.start_time).slice(0, 5),
                  to: String(slots.at(-1)?.end_time).slice(0, 5),
                })
              : undefined
          }
          actions={
            !readOnly &&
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
              <Button variant="secondary" onClick={add}>
                {t("copy.addOnePeriod")}
              </Button>
            ))
          }
        />
        <AsyncList
          state={state.status === "ready" ? { ...state, data: slots } : state}
          onRetry={query.refetch}
          label={moduleI18n.t("timetable:copy.theSchoolDay")}
          className="ui-plain-list bell-day"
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
            if (value.status === "loading")
              return (
                <li className="bell-period">
                  <Skeleton />
                  <Skeleton />
                  <Skeleton />
                </li>
              );
            const slot = value.data;
            return (
              <BellPeriod slot={slot} next={slots[slots.indexOf(slot) + 1]}>
                {!readOnly && (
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
      </Panel>
      <TaskPage
        open={building}
        contentKey={review ? "review" : "edit"}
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
              <TimePicker
                label={moduleI18n.t("timetable:copy.teachingStarts")}
                required
                value={start}
                onChange={setStart}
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
            <ol className="ui-plain-list bell-day">
              {preview.map((row, index) => (
                <BellPeriod key={row.position} slot={row} next={preview[index + 1]} />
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
