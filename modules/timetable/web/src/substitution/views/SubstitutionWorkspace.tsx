import type { ChangeRequestRead, LessonChangesCreate } from "@bod/api-client/types.gen";

import {
  Badge,
  Button,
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
  useRecordCatalog,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useEffect, useState } from "react";

import { availableTimetableItem, dailySections } from "../../workspace/navigation";
import { ExtraWorkspace } from "../extra/ExtraWorkspace";
import { substitutionLessonKey } from "../lessons/model";
import { SubstitutionCandidates } from "../lessons/SubstitutionCandidates";
import { SubstitutionLessons } from "../lessons/SubstitutionLessons";
import { RequestChangeSummary } from "../requests/RequestChangeSummary";
import { TeacherRequests } from "../requests/TeacherRequests";
import { SubstitutionReview } from "../SubstitutionReview";
import { useSubstitution } from "../useSubstitution";
import { SubstitutionWork } from "../work/SubstitutionWork";

export function SubstitutionWorkspace({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
} = {}) {
  const { t } = useTranslation("timetable"),
    m = useSubstitution(),
    { getResource } = useRecordCatalog();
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
    selected = lessons.filter((row) => m.selected.includes(substitutionLessonKey(row)));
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
      {m.section === "extra" && <ExtraWorkspace />}
      {m.section === "absences" &&
        (m.can("timetable.edit") || m.can("timetable.substitute") ? (
          <ResourceManager
            resource={{
              ...getResource("teacher_unavailability"),
              permission: m.can("timetable.substitute") ? "timetable.substitute" : "timetable.edit",
            }}
          />
        ) : (
          <Panel>
            <EmptyState
              title={t("daily.absencesUnavailable")}
              description={t("daily.absencesAccess")}
            />
          </Panel>
        ))}
      {m.section === "lessons" && m.can("timetable.substitute") && m.validPeriod && (
        <SubstitutionWork key={m.scopeKey} from={m.period.from} to={m.period.to} />
      )}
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
            <SubstitutionLessons
              key={m.scopeKey}
              lessons={lessons}
              selected={m.selected}
              onSelect={m.setSelected}
              onEdit={() => setEditing(true)}
              onRecommend={m.recommend}
              pending={m.recommendations.isPending}
            />
          )}
        </Panel>
      )}
      <SubstitutionCandidates model={m} />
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
                    <RequestChangeSummary request={row} />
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
          names={m.draftNames}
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
