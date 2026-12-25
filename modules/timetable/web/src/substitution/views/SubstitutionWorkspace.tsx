import type { ChangeRequestRead } from "@bod/api-client/types.gen";

import {
  DateRangePicker,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  SubNavigation,
  useTranslation,
  useUnsavedChanges,
  ValueText,
} from "@bod/core";
import { useEffect, useState } from "react";

import { AssignmentRequests } from "../../preparation/assignment-requests/views/AssignmentRequests";
import {
  availableTimetableItem,
  dailySections,
  personalRequests,
} from "../../workspace/navigation";
import { useAbsenceNavigation } from "../absences/hooks/useAbsenceNavigation";
import { TeacherAbsences } from "../absences/views/TeacherAbsences";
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
    m = useSubstitution();
  const [request, setRequest] = useState<ChangeRequestRead | null>(null);
  const [impactDirty, setImpactDirty] = useState(false);
  const [search, setSearch] = useState("");
  const { returnToAbsence } = useAbsenceNavigation();
  const personal = personalRequests(m.can, m.ownRequests);
  const dirty = !!m.editing || !!m.draft || !!m.selected.length || !!request || impactDirty;
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const lessons = m.hydrated,
    selected = lessons.filter((row) => m.selected.includes(substitutionLessonKey(row)));
  return (
    <div className="ui-stack" data-compact="true">
      <Panel>
        <SubNavigation
          label={t(personal ? "requests.title" : "navigation.changes")}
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
      {m.section === "extra" && <ExtraWorkspace />}
      {m.section === "nextYear" && <AssignmentRequests />}
      {m.section === "calendar" && <CalendarImpacts onDirtyChange={setImpactDirty} />}
      {m.section === "absences" &&
        (m.can("timetable.edit") || m.can("timetable.substitute") ? (
          <TeacherAbsences day={m.period.from} onOpenLesson={() => setSearch("")} />
        ) : (
          <Panel>
            <EmptyState
              title={t("daily.absencesUnavailable")}
              description={t("daily.absencesAccess")}
            />
          </Panel>
        ))}
      {m.section === "lessons" && m.can("timetable.substitute") && (
        <div className="ui-stack" data-compact="true">
          {returnToAbsence && m.can("timetable.read") && (
            <div className="page-actions">
              <NavigationButton size="default" onClick={returnToAbsence}>
                {t("absence.back")}
              </NavigationButton>
            </div>
          )}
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
            <SubstitutionWork key={`work:${m.scopeKey}`} from={m.period.from} to={m.period.to} />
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
              onEdit={() => m.setEditing({ lessons: selected })}
              onRecommend={m.recommend}
              pending={m.recommendations.isPending}
            />
          )}
        </div>
      )}
      <SubstitutionCandidates model={m} onEdit={(lesson) => m.setEditing({ lessons: [lesson] })} />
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
                        <ValueText
                          emphasis
                          tone={
                            row.status === "proposed"
                              ? "warning"
                              : row.status === "applied"
                                ? "success"
                                : "neutral"
                          }
                        >
                          {t(`substitute.${row.status}`)}
                        </ValueText>
                        <DateText value={row.created_at} />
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
              <LoadMore {...m.proposals.continuation} />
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
      {m.editing && <ChangeLessons {...m.editing} model={m} onClose={() => m.setEditing(null)} />}
      {m.draft && (
        <SubstitutionReview
          changes={m.draft.changes}
          names={m.draft.names}
          onEdit={m.reviseDraft}
          lessons={lessons}
          onClose={() => m.setDraft(null)}
          onSaved={() => {
            const applied = new Set(m.draft?.changes.map((row) => row.lesson_occurrence_id));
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
