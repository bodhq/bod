import type { ChangeRequestRead, LessonChangesCreate } from "@bod/api-client/types.gen";

import {
  Badge,
  BadgeGroup,
  Button,
  Checkbox,
  DateBadge,
  DateRangePicker,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordDialog,
  RecordRow,
  ResourceManager,
  SubNavigation,
  timeLabel,
  useRecordCatalog,
  useTranslation,
  useUnsavedChanges,
  ValueText,
} from "@bod/core";
import { useEffect, useState } from "react";

import { PlanningIssues } from "../../planning/analysis/components/PlanningIssues";
import { analysisCs } from "../../planning/analysis/messages";
import { availableTimetableItem, dailySections } from "../../workspace/navigation";
import { usePlanningData } from "../../workspace/usePlanningData";
import { TeacherRequests } from "../requests/TeacherRequests";
import { SubstitutionReview } from "../SubstitutionReview";
import { useSubstitution } from "../useSubstitution";

export function SubstitutionWorkspace({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
} = {}) {
  const { t, i18n } = useTranslation("timetable"),
    m = useSubstitution(),
    { getResource } = useRecordCatalog();
  const planning = usePlanningData({
    collections: m.section === "lessons" ? ["rooms"] : [],
    includeDirectory: m.section === "lessons",
  });
  const candidateName = (id: unknown, collection: string) => {
    const row = planning.rows(collection).find((item) => item.id === id);
    return row
      ? String(row.display_name ?? row.code ?? row.name ?? row.last_name)
      : (lessons.find((item) =>
          collection === "users" ? item.teacher_id === id : item.room_id === id,
        )?.[collection === "users" ? "teacher_name" : "room_name"] ??
          t(collection === "users" ? "detail.teacher" : "detail.room"));
  };
  const [editing, setEditing] = useState(false),
    [request, setRequest] = useState<ChangeRequestRead | null>(null);
  const resource = getResource("lesson_changes");
  const dirty = editing || !!m.draft || !!m.selected.length || !!request;
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const lessons = m.hydrated,
    selected = lessons.filter((row) =>
      m.selected.includes(row.timetable_entry_id + row.scheduled_date),
    );
  return (
    <div className="ui-stack">
      {dailySections.filter((item) => availableTimetableItem(item, m.can, m.ownRequests)).length >
        1 && (
        <Panel className="ui-stack">
          <PanelHeader title={t("navigation.changes")} description={t("daily.description")} />
          <SubNavigation
            label={t("daily.navigation")}
            items={dailySections
              .filter((item) => availableTimetableItem(item, m.can, m.ownRequests))
              .map((item) => ({
                title: t(item.titleKey),
                icon: item.icon,
                href: `/app/timetable?view=changes&changesTab=${item.id}&changesFrom=${encodeURIComponent(m.period.from)}&changesTo=${encodeURIComponent(m.period.to)}`,
                isActive: () => item.id === m.section,
              }))}
          />
        </Panel>
      )}
      {m.section === "absences" &&
        (m.can("timetable.edit") ? (
          <ResourceManager resource={getResource("teacher_unavailability")} />
        ) : (
          <Panel>
            <EmptyState
              title={t("daily.absencesUnavailable")}
              description={t("daily.absencesAccess")}
            />
          </Panel>
        ))}
      {m.section === "lessons" && m.can("timetable.substitute") && (
        <Panel className="ui-stack">
          <PanelHeader title={t("daily.lessons")} description={t("substitute.hint")} />
          <DateRangePicker
            label={t("substitute.period")}
            value={m.period}
            onChange={m.setPeriod}
            error={!m.validPeriod ? t("daily.invalidPeriod") : undefined}
          />
          {!m.can("timetable.read") ? (
            <EmptyState title={t("daily.readRequired")} description={t("daily.readHint")} />
          ) : !m.validPeriod ? null : m.schedule.isPending ? (
            <LoadingState>{t("review.loading")}</LoadingState>
          ) : m.schedule.isError ? (
            <ErrorState error={m.schedule.error} onRetry={m.schedule.refetch} />
          ) : !lessons.length ? (
            <EmptyState title={t("substitute.noLessons")} />
          ) : (
            <>
              <div className="page-actions">
                <Button
                  disabled={!selected.length || selected.length > 100}
                  onClick={() => setEditing(true)}
                >
                  {t("view.changeLesson")}
                </Button>
                {(["teacher", "room"] as const).map((replace) => (
                  <Button
                    key={replace}
                    variant="secondary"
                    disabled={selected.length !== 1 || m.recommendations.isPending}
                    onClick={() => m.recommendations.mutate(replace)}
                  >
                    {t(`substitute.${replace}`)}
                  </Button>
                ))}
              </div>
              <ul className="ui-plain-list">
                {lessons.map((lesson) => {
                  const id = lesson.timetable_entry_id + lesson.scheduled_date;
                  return (
                    <RecordRow
                      key={id}
                      title={
                        <Checkbox
                          label={lesson.subject_name}
                          aria-label={t("commands.lessonChoice", {
                            subject: lesson.subject_name,
                            group: lesson.group_name,
                            date: new Date(lesson.starts_at).toLocaleString(i18n.resolvedLanguage),
                          })}
                          checked={m.selected.includes(id)}
                          onChange={(event) =>
                            m.setSelected((previous) =>
                              event.target.checked
                                ? [...previous, id]
                                : previous.filter((value) => value !== id),
                            )
                          }
                        />
                      }
                      metadata={
                        <>
                          <DateBadge value={lesson.starts_at} />
                          <Badge kind="time">
                            {timeLabel(lesson.starts_at)}
                            {"–"}
                            {timeLabel(lesson.ends_at)}
                          </Badge>
                          <Badge kind="group">{lesson.group_name}</Badge>
                          <Badge kind="person">{lesson.teacher_name}</Badge>
                          <Badge kind="room">{lesson.room_code ?? t("studio.noRoom")}</Badge>
                          {lesson.change_type && (
                            <Badge kind="status" tone="warning">
                              {t(
                                lesson.change_type === "cancelled"
                                  ? "detail.cancelled"
                                  : "detail.modified",
                              )}
                            </Badge>
                          )}
                        </>
                      }
                    />
                  );
                })}
              </ul>
            </>
          )}
          {m.recommendations.isPending && <LoadingState>{t("review.checking")}</LoadingState>}
          {m.recommendations.isError && <ErrorState error={m.recommendations.error} />}
          {m.recommendations.data && (
            <>
              <p>{t("commands.checked", { count: m.recommendations.data.evaluated_candidates })}</p>
              {!m.recommendations.data.search_complete && <p>{t("commands.searchLimit")}</p>}
              {!m.recommendations.data.candidates.length ? (
                <EmptyState title={t("commands.noCandidates")} />
              ) : (
                <ul className="ui-plain-list">
                  {m.recommendations.data.candidates.map((candidate) => (
                    <RecordRow
                      key={JSON.stringify(candidate.change)}
                      title={t("substitute.candidate", {
                        name: candidate.change.replacement_teacher_id
                          ? candidateName(candidate.change.replacement_teacher_id, "users")
                          : candidateName(candidate.change.replacement_room_id, "rooms"),
                      })}
                      metadata={
                        <ValueText>{t("generator.penalty", { value: candidate.score })}</ValueText>
                      }
                      actions={
                        <Button variant="secondary" onClick={() => m.setDraft([candidate.change])}>
                          {t("commands.preview")}
                        </Button>
                      }
                    >
                      <BadgeGroup>
                        {candidate.reasons.map((reason) => (
                          <ValueText key={reason}>
                            {`rule.${reason}` in analysisCs
                              ? t(`rule.${reason}` as "rule.workloads")
                              : t("commands.unknownRule", { code: reason })}
                          </ValueText>
                        ))}
                      </BadgeGroup>
                      {!!candidate.unverified_conditions.length && (
                        <p>{t("substitute.unverified")}</p>
                      )}
                      <PlanningIssues issues={candidate.preview.issues} />
                    </RecordRow>
                  ))}
                </ul>
              )}
            </>
          )}
        </Panel>
      )}
      {m.section === "requests" && m.ownRequests && !m.can("timetable.substitute") && (
        <TeacherRequests
          period={m.period}
          onPeriodChange={m.setPeriod}
          onDirtyChange={onDirtyChange}
        />
      )}
      {m.section === "requests" && m.can("timetable.substitute") && (
        <Panel className="ui-stack">
          <PanelHeader title={t("substitute.proposals")} />
          {m.proposals.isPending ? (
            <LoadingState>{t("review.loading")}</LoadingState>
          ) : m.proposals.isError ? (
            <ErrorState error={m.proposals.error} onRetry={m.proposals.refetch} />
          ) : !m.proposals.data.length ? (
            <EmptyState title={t("substitute.empty")} />
          ) : (
            <>
              <ul className="ui-plain-list">
                {m.proposals.data.map((row) => (
                  <RecordRow
                    key={row.id}
                    title={row.reason}
                    metadata={
                      <>
                        <Badge
                          kind="status"
                          tone={
                            row.status === "proposed"
                              ? "warning"
                              : row.status === "applied"
                                ? "success"
                                : "neutral"
                          }
                        >
                          {t(`substitute.${row.status}`)}
                        </Badge>
                        <DateBadge value={row.created_at} />
                      </>
                    }
                    actions={
                      <Button variant="secondary" onClick={() => setRequest(row)}>
                        {t("daily.reviewRequest")}
                      </Button>
                    }
                  >
                    <p>{row.decision_note}</p>
                    <Badge kind="count">
                      {t("generator.replacements", { count: row.changes.length })}
                    </Badge>
                  </RecordRow>
                ))}
              </ul>
              <Pagination
                offset={m.offset}
                pageSize={20}
                count={m.proposals.data.length}
                onChange={m.setOffset}
                pending={m.proposals.isFetching}
              />
            </>
          )}
        </Panel>
      )}
      {request && (
        <SubstitutionReview
          changes={request.changes}
          lessons={lessons}
          request={request}
          onDecision={(decision, note, revision) =>
            m.decide.mutateAsync({ id: request.id, decision, note, revision })
          }
          onClose={() => setRequest(null)}
          onSaved={() => setRequest(null)}
        />
      )}
      {editing && (
        <RecordDialog
          title={t("view.changeLesson")}
          fields={resource.fields.filter((field) => field.name !== "lesson_occurrence_id")}
          initial={{ change_type: "modified", room_changed: false }}
          label={t("commands.preview")}
          onClose={() => setEditing(false)}
          onSave={async (values) => {
            const ids = await m.materialize(selected);
            const changes = ids.map(
              (id) =>
                resource.parseCreate({
                  ...values,
                  lesson_occurrence_id: id,
                }) as LessonChangesCreate,
            );
            m.setDraft(changes);
            setEditing(false);
          }}
        />
      )}
      {m.draft && (
        <SubstitutionReview
          changes={m.draft}
          lessons={lessons}
          onClose={() => m.setDraft(null)}
          onSaved={() => {
            m.setDraft(null);
            m.setSelected([]);
            m.recommendations.reset();
          }}
        />
      )}
    </div>
  );
}
