import type { ChangeRequestRead, ScheduleLesson } from "@bod/api-client/types.gen";

import {
  Badge,
  DateBadge,
  DateRangePicker,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  ResourceManager,
  SubNavigation,
  useRecordCatalog,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useEffect, useState } from "react";

import { AssignmentRequests } from "../../preparation/assignment-requests/views/AssignmentRequests";
import {
  availableTimetableItem,
  dailySections,
  personalRequests,
} from "../../workspace/navigation";
import { CalendarImpacts } from "../calendar/views/CalendarImpacts";
import { ExtraWorkspace } from "../extra/views/ExtraWorkspace";
import { useSubstitution } from "../hooks/useSubstitution";
import { ChangeLessons } from "../lessons/components/ChangeLessons";
import { SubstitutionCandidates } from "../lessons/components/SubstitutionCandidates";
import { SubstitutionLessons } from "../lessons/components/SubstitutionLessons";
import { substitutionLessonKey } from "../lessons/model";
import { RequestChangeSummary } from "../requests/components/RequestChangeSummary";
import { TeacherRequests } from "../requests/views/TeacherRequests";
import { SubstitutionWork } from "../work/components/SubstitutionWork";
import { SubstitutionReview } from "./SubstitutionReview";

export function SubstitutionWorkspace({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
} = {}) {
  const { t } = useTranslation("timetable"),
    m = useSubstitution(),
    { getResource } = useRecordCatalog();
  const [editing, setEditing] = useState<ScheduleLesson[] | null>(null),
    [request, setRequest] = useState<ChangeRequestRead | null>(null);
  const [impactDirty, setImpactDirty] = useState(false);
  const [search, setSearch] = useState("");
  const personal = personalRequests(m.can, m.ownRequests);
  const dirty = !!editing || !!m.draft || !!m.selected.length || !!request || impactDirty;
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const lessons = m.hydrated,
    selected = lessons.filter((row) => m.selected.includes(substitutionLessonKey(row)));
  return (
    <div className="ui-stack">
      <SubNavigation
        label={t(personal ? "requests.title" : "navigation.changes")}
        description={personal ? undefined : t("daily.description")}
        items={dailySections
          .filter((item) => availableTimetableItem(item, m.can, m.ownRequests))
          .map((item) => ({
            title: t(item.titleKey),
            icon: item.icon,
            href: `/app/timetable?view=changes&changesTab=${item.id}&changesFrom=${encodeURIComponent(m.period.from)}&changesTo=${encodeURIComponent(m.period.to)}`,
            isActive: () => item.id === m.section,
          }))}
      />
      {m.section === "extra" && <ExtraWorkspace />}
      {m.section === "nextYear" && <AssignmentRequests />}
      {m.section === "calendar" && <CalendarImpacts onDirtyChange={setImpactDirty} />}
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
      {m.section === "lessons" && m.can("timetable.substitute") && (
        <Panel className="ui-stack">
          <div className="ui-form-grid" data-layout="filters">
            <DateRangePicker
              label={t("substitute.period")}
              value={m.period}
              onChange={m.setPeriod}
              error={!m.validPeriod ? t("daily.invalidPeriod") : undefined}
            />
            {m.can("timetable.read") && (
              <Input
                type="search"
                label={t("substitute.search")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
          </div>
          {m.validPeriod && m.can("timetable.read") && (
            <SubstitutionWork key={m.scopeKey} from={m.period.from} to={m.period.to} />
          )}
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
              search={search}
              clearSearch={() => setSearch("")}
              selected={m.selected}
              onSelect={m.setSelected}
              onEdit={() => setEditing(selected)}
              onRecommend={m.recommend}
              pending={m.recommendations.isPending}
            />
          )}
        </Panel>
      )}
      <SubstitutionCandidates model={m} onEdit={(lesson) => setEditing([lesson])} />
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
                      <NavigationButton size="default" onClick={() => setRequest(row)}>
                        {t("daily.reviewRequest")}
                      </NavigationButton>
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
      {editing && <ChangeLessons lessons={editing} model={m} onClose={() => setEditing(null)} />}
      {m.draft && (
        <SubstitutionReview
          changes={m.draft}
          names={m.draftNames}
          lessons={lessons}
          onClose={() => m.setDraft(null)}
          onSaved={() => {
            const applied = new Set(m.draft?.map((row) => row.lesson_occurrence_id));
            const changed = new Set(
              lessons
                .filter((row) => row.lesson_occurrence_id && applied.has(row.lesson_occurrence_id))
                .map(substitutionLessonKey),
            );
            m.setDraft(null);
            m.setSelected((current) => current.filter((key) => !changed.has(key)));
          }}
        />
      )}
    </div>
  );
}
