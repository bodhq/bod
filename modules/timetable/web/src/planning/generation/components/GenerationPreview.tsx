import type { GenerationResult, GenerationPreview as PreviewData } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";
import type { GenerationFindingFilter } from "../review";

import {
  Button,
  ChoiceGroup,
  DetailList,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  RecordRow,
  Select,
  useQueryValue,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { useEffect, useState } from "react";

import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { isPreferenceFinding } from "../../analysis/findings";
import { TimetableCanvas } from "../../editor/components/TimetableCanvas";
import { useGenerationPreview } from "../useGenerationPreview";
import { GenerationReadiness } from "./GenerationReadiness";

export function GenerationPreview({
  model,
  runId,
  onLoaded,
  attempt,
  result,
  resultRevision,
  action,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  runId: string;
  attempt: number;
  onLoaded: (preview: PreviewData) => void;
  result: GenerationResult;
  resultRevision: string | null;
  action?: ReactNode;
}) {
  const { t, i18n } = useTranslation("timetable");
  const m = useGenerationPreview(model, runId, attempt);
  useEffect(() => {
    if (m.query.data) onLoaded(m.query.data);
  }, [m.query.data, onLoaded]);
  const [view, setView] = useState("timetable");
  const [offset, setOffset] = useState(0);
  const [findingCode, setFindingCode] = useState<GenerationFindingFilter>();
  const [, setRule] = useQueryValue("rule");
  if (m.query.isPending)
    return <LoadingState layout="canvas">{t("generator.previewLoading")}</LoadingState>;
  if (m.query.isError) return <ErrorState error={m.query.error} onRetry={m.query.refetch} />;
  const data = m.query.data;
  const assignment = m.assignments.find((row) => row.id === m.selected?.teaching_assignment_id);
  const slot = m.overview?.time_slots.find((row) => row.id === m.selected?.time_slot_id);
  const showFindings = (code?: GenerationFindingFilter) => {
    setFindingCode(code);
    setOffset(0);
    setView("findings");
  };
  const findings =
    findingCode === "preferences"
      ? data.issues.filter(isPreferenceFinding)
      : findingCode === "errors"
        ? data.issues.filter((issue) => issue.severity === "error")
        : findingCode
          ? data.issues.filter((issue) => issue.code === findingCode)
          : data.issues;
  const groupFindings = !findingCode || findingCode === "preferences";
  return (
    <div className="ui-stack">
      <GenerationReadiness
        preview={data}
        result={result}
        resultRevision={resultRevision}
        currentRevision={model.data.overview?.revision}
        onFindings={showFindings}
      />
      {action}
      <div className="page-actions">
        <Button
          variant="secondary"
          onClick={() => m.query.refetch()}
          isLoading={m.query.isFetching}
        >
          {t("generator.refreshPreview")}
        </Button>
      </div>
      <ViewSwitcher
        label={t("generator.previewView")}
        value={view}
        onChange={(value) => {
          setView(value);
          setOffset(0);
          if (value === "findings") setFindingCode(undefined);
        }}
        items={[
          { id: "timetable", title: t("generator.previewTimetable") },
          { id: "changes", title: t("generator.previewChanges", { count: m.changes.length }) },
          { id: "findings", title: t("generator.reviewResult") },
        ]}
      />
      {view === "timetable" && (
        <TimetableCanvas
          model={m.calendar}
          validateLocally={false}
          toolbar={
            <div className="ui-stack">
              <ChoiceGroup
                label={t("generator.previewSide")}
                value={m.side}
                onChange={(value) => {
                  m.setSide(value);
                  m.setSelectedId("");
                }}
                options={[
                  { value: "before", label: t("generator.original") },
                  { value: "after", label: t("generator.proposal") },
                ]}
              />
              <div className="ui-form-grid" data-layout="filters">
                <Select
                  label={t("studio.group")}
                  searchable
                  value={m.groupId}
                  onValueChange={(value) => {
                    m.setGroupId(value);
                    m.setTeacherId("");
                  }}
                >
                  <option value="">{t("workspace.allGroups")}</option>
                  {m.groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </Select>
                <Select
                  label={t("studio.teacher")}
                  searchable
                  value={m.teacherId}
                  onValueChange={(value) => {
                    m.setTeacherId(value);
                    m.setGroupId("");
                  }}
                >
                  <option value="">{t("generator.allTeachers")}</option>
                  {[
                    ...new Map(
                      data.after.assignments.map((row) => [row.teacher_id, row.teacher_name]),
                    ),
                  ].map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </Select>
                <Select
                  label={t("studio.week")}
                  value={m.week?.id ?? ""}
                  onValueChange={m.setWeekId}
                >
                  {m.overview?.cycle_weeks.map((week) => (
                    <option key={week.id} value={week.id}>
                      {week.code}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          }
        />
      )}
      {view === "findings" && (
        <>
          {findingCode && (
            <Button variant="secondary" onClick={() => showFindings()}>
              {t("generator.allFindings")}
            </Button>
          )}
          <PlanningIssues
            issues={groupFindings ? findings : findings.slice(offset, offset + 10)}
            grouped={groupFindings}
            context={{ ...m.calendar, entries: data.after.entries }}
            onLocate={(id) => {
              m.locate(id);
              setView("timetable");
            }}
            onRule={(id) => setRule(id, { step: "preferences", workspace: "" })}
          />
          {!groupFindings && (
            <Pagination
              offset={offset}
              count={findings.slice(offset, offset + 10).length}
              total={findings.length}
              pageSize={10}
              onChange={setOffset}
            />
          )}
        </>
      )}
      {view === "changes" && (
        <>
          {m.changes.length ? (
            <p>{t("generator.identityHint")}</p>
          ) : (
            <EmptyState title={t("generator.noPlacementChanges")} />
          )}
          <ul className="ui-plain-list">
            {m.changes.slice(offset, offset + 20).map((change) => {
              const row = change.after ?? change.before;
              const a = (change.after ? data.after : data.before).assignments.find(
                (a) => a.teaching_assignment_id === row?.teaching_assignment_id,
              );
              const term = (entry: typeof row) => {
                if (!entry) return t("generator.notPlaced");
                const snapshot = entry === change.before ? data.before : data.after;
                const time = snapshot.time_slots.find((slot) => slot.id === entry.time_slot_id);
                const week = snapshot.cycle_weeks.find((week) => week.id === entry.cycle_week_id);
                return t("generator.changeTerm", {
                  week: week?.code ?? "",
                  day: new Intl.DateTimeFormat(i18n.resolvedLanguage, {
                    weekday: "short",
                    timeZone: "UTC",
                  }).format(new Date(Date.UTC(2026, 0, 4 + Number(entry.day_of_week)))),
                  position: time?.position ?? "",
                  time: time
                    ? t("review.timeRange", {
                        from: time.start_time.slice(0, 5),
                        to: time.end_time.slice(0, 5),
                      })
                    : "",
                  room: String(entry.room_code ?? entry.room_name ?? t("studio.noRoom")),
                });
              };
              return (
                <RecordRow
                  key={`${change.kind}:${change.before?.id ?? ""}:${change.after?.id ?? ""}`}
                  title={t("analysis.source", {
                    subject: a?.subject_name ?? t("studio.teaching"),
                    group: a?.group_name ?? "",
                  })}
                  metadata={t(`generator.change.${change.kind}`)}
                  actions={
                    row && (
                      <Button
                        variant="secondary"
                        onClick={() => {
                          m.locate(String(row.id), change.after ? "after" : "before");
                          setView("timetable");
                        }}
                      >
                        {t("analysis.locate")}
                      </Button>
                    )
                  }
                >
                  <DetailList
                    items={[
                      { key: "before", label: t("generator.original"), value: term(change.before) },
                      { key: "after", label: t("generator.proposal"), value: term(change.after) },
                    ]}
                  />
                </RecordRow>
              );
            })}
          </ul>
          <Pagination
            offset={offset}
            count={m.changes.slice(offset, offset + 20).length}
            total={m.changes.length}
            pageSize={20}
            onChange={setOffset}
          />
        </>
      )}

      {m.selected && (
        <Dialog
          open
          title={assignment ? m.calendar.subject(assignment) : t("studio.teaching")}
          onClose={() => m.setSelectedId("")}
          showCancel
        >
          <DetailList
            items={[
              {
                key: "group",
                label: t("studio.group"),
                value: assignment ? m.calendar.group(assignment) : "",
              },
              {
                key: "teacher",
                label: t("studio.teacher"),
                value: assignment
                  ? m.calendar.name(assignment.teacher_id, "users", t("studio.teacher"))
                  : "",
              },
              {
                key: "time",
                label: t("generator.lessonTime"),
                value: `${slot?.start_time.slice(0, 5) ?? ""}–${slot?.end_time.slice(0, 5) ?? ""}`,
              },
              {
                key: "room",
                label: t("studio.room"),
                value: m.selected.room_id
                  ? m.calendar.name(m.selected.room_id, "rooms", t("studio.room"))
                  : t("studio.noRoom"),
              },
            ]}
          />
        </Dialog>
      )}
    </div>
  );
}
