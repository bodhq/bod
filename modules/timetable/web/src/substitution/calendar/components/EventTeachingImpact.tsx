import type {
  CalendarEventExtraLessonImpact,
  CalendarEventLessonImpact,
  EventRead,
  SelectedEventLesson,
  TeachingImpactDecision,
} from "@bod/api-client";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  DateText,
  EmptyState,
  ErrorState,
  ItemTitle,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  Stack,
  useDiscardChanges,
  usePageSeries,
  usePermissions,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useEffect, useState } from "react";

import { eventImpactQueries, impactLimits, impactReason } from "../api";
import { ApplyImpactForm, type ImpactSelection, type SelectedImpactSummary } from "./ImpactForms";
import { ImpactHistory } from "./ImpactHistory";

type Selected = ({ lesson: SelectedEventLesson } | { extra: string }) & {
  summary: SelectedImpactSummary;
};

export function EventTeachingImpact({
  event,
  onClose,
  onDirtyChange,
}: {
  event: EventRead;
  onClose?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const can = usePermissions();
  const { t } = useTranslation("timetable");
  const allowed = can("timetable.edit") || can("timetable.substitute");
  if (allowed && Date.parse(event.ends_at) - Date.parse(event.starts_at) > 31 * 86400000)
    return (
      <Panel>
        <p>{t("eventImpact.intervalLimit")}</p>
      </Panel>
    );
  return allowed ? (
    <ImpactPreview
      key={event.occurrence_id ?? event.id}
      event={event}
      onClose={onClose}
      onDirtyChange={onDirtyChange}
    />
  ) : null;
}

function ImpactPreview({
  event,
  onClose,
  onDirtyChange,
}: {
  event: EventRead;
  onClose?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();

  const [kind, setKind] = useState<"lesson" | "extra">("lesson");
  const query = usePageSeries(
    (offset) => eventImpactQueries.preview(event.id, offset, event.occurrence_id),
    {
      size: impactLimits.preview,
      revision: (page) => page.impact_revision,
      count: (p) => Math.max(p.lessons.length, p.extra_lessons.length),
      total: (p) => Math.max(p.total, p.extra_total),
      merge: (pages) => ({
        ...pages[0],
        lessons: pages.flatMap((p) => p.lessons),
        extra_lessons: pages.flatMap((p) => p.extra_lessons),
      }),
    },
  );
  const [selection, select] = useState(new Map<string, Selected>());
  const [revision, setRevision] = useState<string | null>(null);
  const [confirmation, confirm] = useState<{
    command: ImpactSelection;
    items: SelectedImpactSummary[];
  } | null>(null);
  const [receipt, setReceipt] = useState<TeachingImpactDecision | null>(null);
  const dirty = selection.size > 0 || confirmation !== null;
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const close = useDiscardChanges(dirty, false, onClose ?? (() => {}));
  const preview = query.data;
  const stale = selection.size > 0 && revision !== preview?.impact_revision;
  const choose = (key: string, value: Selected, checked: boolean) => {
    if (!preview || stale || query.isFetching) return;
    const next = new Map(selection);
    if (checked && next.size < impactLimits.selection) next.set(key, value);
    if (!checked) next.delete(key);
    select(next);
    setRevision(next.size ? preview.impact_revision : null);
  };
  const clear = () => {
    select(new Map());
    setRevision(null);
  };
  if (confirmation)
    return (
      <ApplyImpactForm
        event={event}
        selection={confirmation.command}
        items={confirmation.items}
        onClose={() => confirm(null)}
        onSaved={(result) => {
          setReceipt(result);
          confirm(null);
          clear();
        }}
      />
    );
  const caption = (row: CalendarEventLessonImpact | CalendarEventExtraLessonImpact) =>
    [
      row.group_name,
      row.subject_name,
      row.teacher_name,
      row.room_name && t("eventImpact.roomLabel", { name: row.room_name }),
    ]
      .filter(Boolean)
      .join(", ");
  const blockers = (row: CalendarEventLessonImpact | CalendarEventExtraLessonImpact) => {
    const reasons = new Set(row.selection_blockers ?? []);
    if (Date.parse(row.starts_at) <= Date.now())
      reasons.add("calendar_teaching_impact_lesson_not_future");
    if (!row.directly_targeted_group) reasons.add("calendar_teaching_impact_indirect_group");
    if ("extra_lesson_id" in row && !can("timetable.extra.review"))
      reasons.add("calendar_teaching_impact_extra_permission");
    return [...reasons].map((code) => (
      <p key={code}>{t(impactReason(code) ?? "eventImpact.unavailable")}</p>
    ));
  };
  const enabled =
    can("timetable.substitute") &&
    preview?.eligibility_available === true &&
    (preview.occurrence_id ?? null) === (event.occurrence_id ?? null) &&
    !stale &&
    !query.isFetching &&
    !query.error &&
    !query.continuation.failed &&
    !query.continuation.pending;
  return (
    <Stack>
      <Panel stack>
        <PanelHeader
          title={onClose ? event.title : t("eventImpact.previewTitle")}
          description={t("eventImpact.hint")}
          actions={
            onClose && (
              <NavigationButton size="default" onClick={close}>
                {t("eventImpact.back")}
              </NavigationButton>
            )
          }
        />
        {event.occurrence_id && (
          <p>
            {t("eventImpact.onlyDate")} <DateText value={event.starts_at} includeTime />
          </p>
        )}
        {event.status !== "active" && (
          <p>{t(event.status === "draft" ? "eventImpact.draft" : "eventImpact.cancelled")}</p>
        )}
        {receipt && (
          <p role="status">{t("eventImpact.saved", { count: receipt.changes.length })}</p>
        )}
        {query.isPending ? (
          <LoadingState />
        ) : query.error ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : (
          preview && (
            <>
              <p>
                {t(
                  preview.attendance_included
                    ? "eventImpact.attendanceIncluded"
                    : "eventImpact.attendanceUnchecked",
                )}
              </p>
              <p>
                {t(
                  preview.reservations_included
                    ? "eventImpact.reservationsIncluded"
                    : "eventImpact.reservationsUnchecked",
                )}
              </p>
              {(preview.attendance?.some((row) => row.restricted) ||
                preview.reservations?.some((row) => row.restricted)) && (
                <p>{t("eventImpact.restricted")}</p>
              )}
              {!preview.eligibility_available && (
                <p role="status">
                  {t(impactReason(preview.confirmation_blockers?.[0]) ?? "eventImpact.unavailable")}
                </p>
              )}
              {stale && <p role="alert">{t("eventImpact.stale")}</p>}
              <p>{t("eventImpact.selection", { count: selection.size })}</p>
              <p>{t("eventImpact.selectionHint", { limit: impactLimits.selection })}</p>
              <ChoiceGroup
                variant="filter"
                label={t("eventImpact.teachingKind")}
                value={kind}
                onChange={(value) => {
                  setKind(value);
                }}
                options={[
                  { value: "lesson", label: t("eventImpact.regularKind") },
                  { value: "extra", label: t("eventImpact.extraKind") },
                ]}
              />
              {kind === "lesson" && (
                <>
                  <ItemTitle>{t("eventImpact.lessons", { count: preview.total })}</ItemTitle>
                  {!preview.lessons.length ? (
                    <EmptyState title={t("eventImpact.noLessons")} />
                  ) : (
                    <ul className="ui-plain-list">
                      {preview.lessons.map((row) => {
                        const key = `lesson:${row.timetable_entry_id}:${row.scheduled_date}`;
                        const blocked = blockers(row);
                        return (
                          <RecordRow
                            key={key}
                            title={
                              <>
                                <DateText value={row.starts_at} includeTime />
                                {" – "}
                                <DateText value={row.ends_at} includeTime />
                              </>
                            }
                          >
                            <p>{caption(row)}</p>
                            <p>{t("eventImpact.students", { count: row.student_ids.length })}</p>
                            {blocked}
                            <Checkbox
                              label={t("eventImpact.selectLesson")}
                              checked={selection.has(key)}
                              disabled={
                                !enabled ||
                                !!blocked.length ||
                                (!selection.has(key) && selection.size >= impactLimits.selection)
                              }
                              onChange={(e) =>
                                choose(
                                  key,
                                  {
                                    lesson: {
                                      timetable_entry_id: row.timetable_entry_id,
                                      scheduled_date: row.scheduled_date,
                                    },
                                    summary: {
                                      key,
                                      title: caption(row),
                                      startsAt: row.starts_at,
                                      endsAt: row.ends_at,
                                    },
                                  },
                                  e.target.checked,
                                )
                              }
                            />
                          </RecordRow>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
              {kind === "extra" && (
                <>
                  <ItemTitle>{t("eventImpact.extras", { count: preview.extra_total })}</ItemTitle>
                  {!preview.extra_lessons.length ? (
                    <EmptyState title={t("eventImpact.noExtras")} />
                  ) : (
                    <ul className="ui-plain-list">
                      {preview.extra_lessons.map((row) => {
                        const key = `extra:${row.extra_lesson_id}`;
                        const blocked = blockers(row);
                        return (
                          <RecordRow
                            key={key}
                            title={
                              <>
                                <DateText value={row.starts_at} includeTime />
                                {" – "}
                                <DateText value={row.ends_at} includeTime />
                              </>
                            }
                          >
                            <p>{caption(row)}</p>
                            <p>{t("eventImpact.students", { count: row.student_ids.length })}</p>
                            {blocked}
                            <Checkbox
                              label={t("eventImpact.selectExtra")}
                              checked={selection.has(key)}
                              disabled={
                                !enabled ||
                                !!blocked.length ||
                                (!selection.has(key) && selection.size >= impactLimits.selection)
                              }
                              onChange={(e) =>
                                choose(
                                  key,
                                  {
                                    extra: row.extra_lesson_id,
                                    summary: {
                                      key,
                                      title: caption(row),
                                      startsAt: row.starts_at,
                                      endsAt: row.ends_at,
                                    },
                                  },
                                  e.target.checked,
                                )
                              }
                            />
                          </RecordRow>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
              {(query.continuation.failed ||
                (kind === "lesson"
                  ? preview.lessons.length < preview.total
                  : preview.extra_lessons.length < preview.extra_total)) && (
                <LoadMore {...query.continuation} />
              )}
              <div className="page-actions">
                <Button
                  disabled={!enabled || !selection.size}
                  onClick={() => {
                    if (!revision) return;
                    const values = [...selection.values()];
                    confirm({
                      command: {
                        expected_impact_revision: revision,
                        occurrence_id: event.occurrence_id ?? null,
                        lessons: values.flatMap((row) => ("lesson" in row ? [row.lesson] : [])),
                        extra_lesson_ids: values.flatMap((row) =>
                          "extra" in row ? [row.extra] : [],
                        ),
                      },
                      items: values.map((row) => row.summary),
                    });
                  }}
                >
                  {t("eventImpact.review")}
                </Button>
                {!!selection.size && (
                  <Button variant="secondary" onClick={clear}>
                    {t("eventImpact.clearSelection")}
                  </Button>
                )}
              </div>
            </>
          )
        )}
      </Panel>
      {can("timetable.substitute") && (
        <ImpactHistory event={event.id} occurrence={event.occurrence_id} />
      )}
    </Stack>
  );
}
