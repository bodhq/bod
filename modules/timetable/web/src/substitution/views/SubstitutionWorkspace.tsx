import type { ChangeRequestRead } from "@bod/api-client/types.gen";

import {
  Badge,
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
  PanelToolbar,
  RecordRow,
  Stack,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useEffect, useState } from "react";

import { AssignmentRequests } from "../../preparation/assignment-requests/views/AssignmentRequests";
import { WorkspaceNavigation } from "../../workspace/components/WorkspaceNavigation";
import {
  availableTimetableItem,
  dailySections,
  personalRequests,
} from "../../workspace/navigation";
import { useAbsenceNavigation } from "../absences/hooks/useAbsenceNavigation";
import { TeacherAbsences } from "../absences/views/TeacherAbsences";
import { CalendarImpacts } from "../calendar/views/CalendarImpacts";
import { ExtraWorkspace } from "../extra/views/ExtraWorkspace";
import { useSubstitution, useSubstitutionRoute } from "../hooks/useSubstitution";
import { ChangeLessons } from "../lessons/components/ChangeLessons";
import { SubstitutionCandidates } from "../lessons/components/SubstitutionCandidates";
import { SubstitutionLessons } from "../lessons/components/SubstitutionLessons";
import { substitutionLessonKey } from "../lessons/model";
import { RequestChangeSummary } from "../requests/components/RequestChangeSummary";
import { TeacherRequests } from "../requests/views/TeacherRequests";
import { SubstitutionWork } from "../work/components/SubstitutionWork";
import { SubstitutionReview } from "./SubstitutionReview";

type WorkspaceProps = {
  onDirtyChange?: (dirty: boolean) => void;
};

export function SubstitutionWorkspace({ onDirtyChange }: WorkspaceProps) {
  const { t } = useTranslation("timetable");
  const route = useSubstitutionRoute();
  const personal = personalRequests(route.can, route.ownRequests);
  return (
    <div className="ui-stack substitution-workspace">
      <WorkspaceNavigation
        label={t(personal ? "requests.title" : "navigation.changes")}
        items={dailySections
          .filter((item) => availableTimetableItem(item, route.can, route.ownRequests))
          .map((item) => ({
            title: t(item.titleKey),
            icon: item.icon,
            href: `/app/timetable?view=changes&changesTab=${item.id}&changesFrom=${encodeURIComponent(route.period.from)}&changesTo=${encodeURIComponent(route.period.to)}`,
            isActive: () => item.id === route.section,
          }))}
      />
      {/* vyber a koncept zahodime az po skutecne zmene zalozky */}
      <SubstitutionSection key={route.section} route={route} onDirtyChange={onDirtyChange} />
    </div>
  );
}

function SubstitutionSection({
  route,
  onDirtyChange,
}: WorkspaceProps & { route: ReturnType<typeof useSubstitutionRoute> }) {
  const { t } = useTranslation("timetable");
  const m = useSubstitution(route);
  const [request, setRequest] = useState<ChangeRequestRead | null>(null);
  const [impactDirty, setImpactDirty] = useState(false);
  const [search, setSearch] = useState("");
  const { returnToAbsence } = useAbsenceNavigation();
  const dirty = !!m.editing || !!m.draft || !!m.selected.length || !!request || impactDirty;
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const lessons = m.hydrated,
    selected = lessons.filter((row) => m.selected.includes(substitutionLessonKey(row)));
  return (
    <>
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
        <Stack>
          <PanelHeader
            variant="page"
            title={t("daily.lessons")}
            description={t("daily.lessonsHint")}
          />
          {returnToAbsence && m.can("timetable.read") && (
            <div className="page-actions">
              <NavigationButton size="default" onClick={returnToAbsence}>
                {t("absence.back")}
              </NavigationButton>
            </div>
          )}
          <SubstitutionLessons
            key={m.scopeKey}
            toolbar={(switcher) => (
              <>
                <PanelToolbar>
                  <DateRangePicker
                    fieldWidth="standard"
                    aria-label={t("substitute.period")}
                    value={m.period}
                    onChange={m.setPeriod}
                    error={!m.validPeriod ? t("daily.invalidPeriod") : undefined}
                  />
                  {m.can("timetable.read") && (
                    <Input
                      type="search"
                      fieldWidth="standard"
                      aria-label={t("substitute.search")}
                      placeholder={t("substitute.findLesson")}
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  )}
                  {switcher}
                </PanelToolbar>
                {m.validPeriod && m.can("timetable.read") && (
                  <SubstitutionWork
                    key={`work:${m.scopeKey}`}
                    from={m.period.from}
                    to={m.period.to}
                  />
                )}
              </>
            )}
            fallback={
              !m.can("timetable.read") ? (
                <EmptyState title={t("daily.readRequired")} description={t("daily.readHint")} />
              ) : !m.validPeriod ? null : m.schedule.isPending ? (
                <LoadingState layout="list">{t("review.loading")}</LoadingState>
              ) : m.schedule.isError ? (
                <ErrorState error={m.schedule.error} onRetry={m.schedule.refetch} />
              ) : !lessons.length ? (
                <EmptyState title={t("substitute.noLessons")} />
              ) : undefined
            }
            lessons={lessons}
            search={search}
            clearSearch={() => setSearch("")}
            selected={m.selected}
            onSelect={m.setSelected}
            onEdit={() => m.setEditing({ lessons: selected })}
            onRecommend={m.recommend}
            pending={m.recommendations.isPending}
          />
        </Stack>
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
        <Panel stack>
          <PanelHeader
            variant="page"
            title={t("substitute.proposals")}
            description={t("substitute.proposalsHint")}
          />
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
          original={m.draft.original}
          targetPeriod={m.draft.targetPeriod}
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
    </>
  );
}
