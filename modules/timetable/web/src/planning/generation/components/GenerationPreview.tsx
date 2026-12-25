import type { GenerationResult, GenerationPreview as PreviewData } from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";
import type { GenerationFindingFilter } from "../review";

import {
  Button,
  ChoiceGroup,
  DetailList,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MoreRows,
  NavigationButton,
  PanelHeader,
  RecordRow,
  Select,
  useQueryValue,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import {
  ArrowLeft,
  CalendarRange,
  ClipboardCheck,
  GitCompareArrows,
  ListChecks,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { weekdays } from "../../../grid/names";
import { PlanningIssues } from "../../analysis/components/PlanningIssues";
import { findingTitleKey, isPreferenceFinding } from "../../analysis/findings";
import { CycleWeekChoice } from "../../editor/components/CycleWeekChoice";
import { TimetableCanvas } from "../../editor/components/TimetableCanvas";
import { useGenerationPreview } from "../hooks/useGenerationPreview";
import { transferPairs } from "../review";
import { GenerationReadiness } from "./GenerationReadiness";
import { TransferPairs } from "./TransferPairs";

export function GenerationPreview({
  model,
  runId,
  onLoaded,
  attempt,
  result,
  resultRevision,
  initialFilter,
  active,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  runId: string;
  attempt: number;
  onLoaded: (preview: PreviewData) => void;
  result: GenerationResult;
  resultRevision: string | null;
  active: boolean;
  initialFilter?: GenerationFindingFilter;
}) {
  const { t } = useTranslation("timetable");
  const m = useGenerationPreview(model, runId, attempt, active ? null : resultRevision);
  useEffect(() => {
    if (m.query.data) onLoaded(m.query.data);
  }, [m.query.data, onLoaded]);
  const [view, setView] = useState(initialFilter ? "findings" : active ? "timetable" : "summary");
  const [offset, setOffset] = useState(0);
  const [origin, setOrigin] = useState<{ view: string; key?: string }>();
  const [findingCode, setFindingCode] = useState<GenerationFindingFilter | undefined>(
    initialFilter,
  );
  const pairs = useMemo(
    () => (findingCode === "room_transfer" && m.query.data ? transferPairs(m.query.data) : null),
    [findingCode, m.query.data],
  );
  const heading = useRef<HTMLElement>(null);
  const reveal = (key?: string) =>
    requestAnimationFrame(() => {
      const row = key
        ? heading.current?.querySelector<HTMLElement>(`[data-preview-origin="${CSS.escape(key)}"]`)
        : null;
      const target = row ?? heading.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: row ? "center" : "start" });
    });
  const locate = (id: string, side: "before" | "after" = "after", key?: string) => {
    setOrigin({ view, key });
    m.locate(id, side);
    setView("timetable");
  };
  const changeView = (value: string) => {
    setView(value);
    setOrigin(undefined);
    if (value === origin?.view) {
      reveal(origin.key);
      return;
    }
    setOffset(0);
    setFindingCode(undefined);
  };
  const searchChanges = (value: string) => {
    m.setChangeSearch(value);
    setOffset(0);
  };
  const [, setRule] = useQueryValue("rule");
  if (m.query.isPending)
    return <LoadingState layout="inline">{t("generator.previewLoading")}</LoadingState>;
  if (m.query.isError) return <ErrorState error={m.query.error} onRetry={m.query.refetch} />;
  const data = m.query.data;
  const outdated = resultRevision !== data.result_revision;
  const assignment = m.assignments.find((row) => row.id === m.selected?.teaching_assignment_id);
  const slot = m.overview?.time_slots.find((row) => row.id === m.selected?.time_slot_id);
  const showFindings = (code?: GenerationFindingFilter) => {
    setFindingCode(code);
    setOffset(0);
    setView("findings");
    reveal();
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
  const backLabel = t(
    origin?.view === "changes"
      ? "generator.backToChanges"
      : findingCode === "room_transfer"
        ? "generator.backToTransfers"
        : "generator.backToFindings",
  );
  return (
    <section
      className="ui-stack"
      ref={heading}
      tabIndex={-1}
      aria-label={t("generator.previewView")}
    >
      <ViewSwitcher
        label={t("generator.previewView")}
        value={view}
        onChange={changeView}
        items={[
          { id: "summary", icon: ClipboardCheck, title: t("generator.summary") },
          { id: "timetable", icon: CalendarRange, title: t("generator.previewTimetable") },
          {
            id: "changes",
            icon: GitCompareArrows,
            title: t("generator.previewChanges", { count: m.changes.length }),
          },
          { id: "findings", icon: ListChecks, title: t("generator.reviewResult") },
        ]}
      />
      {outdated && (
        <div className="page-actions">
          <p role="status">{t("generator.newerPreview")}</p>
          <Button
            variant="secondary"
            onClick={() => m.query.refetch()}
            isLoading={m.query.isFetching}
          >
            {t("generator.refreshPreview")}
          </Button>
        </div>
      )}
      {view === "summary" && (
        <GenerationReadiness
          preview={data}
          changes={m.changes}
          result={result}
          resultRevision={resultRevision}
          currentRevision={model.data.overview?.revision}
          onFindings={showFindings}
          active={active}
        />
      )}
      {view === "timetable" && (
        <TimetableCanvas
          model={m.calendar}
          validateLocally={false}
          toolbar={
            <>
              {origin && (
                <NavigationButton
                  size="default"
                  aria-label={backLabel}
                  onClick={() => changeView(origin.view)}
                >
                  <ArrowLeft aria-hidden="true" />
                  {backLabel}
                </NavigationButton>
              )}
              <ChoiceGroup
                variant="filter"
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
              <Select
                label={t("studio.group")}
                searchable
                value={m.groupId}
                onValueChange={m.setGroupId}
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
                onValueChange={m.setTeacherId}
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
              <CycleWeekChoice
                weeks={m.overview?.cycle_weeks ?? []}
                value={m.week?.id ?? ""}
                onChange={m.setWeekId}
              />
            </>
          }
        />
      )}
      {view === "findings" && (
        <>
          {findingCode && (
            <PanelHeader
              level="h3"
              title={
                findingCode === "room_transfer"
                  ? t("analysis.room_transfers")
                  : findingCode === "preferences"
                    ? t("generator.allPreferences")
                    : findingCode === "errors"
                      ? t("generator.blockers")
                      : findings[0]
                        ? t(findingTitleKey(findings[0]))
                        : t("generator.reviewResult")
              }
              actions={
                <Button variant="secondary" size="sm" onClick={() => showFindings()}>
                  {t("generator.allFindings")}
                </Button>
              }
            />
          )}
          {!findings.length && <EmptyState title={t("review.noFindings")} />}
          {pairs?.length ? (
            <TransferPairs
              pairs={pairs}
              weeks={data.after.cycle_weeks}
              offset={offset}
              setOffset={setOffset}
              locate={(id, key) => locate(id, "after", key)}
            />
          ) : (
            <PlanningIssues
              issues={groupFindings ? findings : findings.slice(0, offset + 10)}
              grouped={groupFindings}
              context={{ ...m.calendar, entries: data.after.entries }}
              onLocate={(id) => locate(id)}
              onRule={(id) => setRule(id, { step: "preferences", workspace: "" })}
            />
          )}
          {!groupFindings && !pairs?.length && (
            <MoreRows offset={offset} total={findings.length} pageSize={10} onChange={setOffset} />
          )}
        </>
      )}
      {view === "changes" && (
        <>
          {m.changes.length ? (
            <>
              <p>{t("generator.identityHint")}</p>
              <Input
                type="search"
                label={t("generator.findChange")}
                value={m.changeSearch}
                onChange={(event) => searchChanges(event.target.value)}
              />
              {m.changeSearch.trim() && (
                <div className="page-actions">
                  <span role="status">
                    {m.matchingChanges.length
                      ? t("generator.matchCount", {
                          count: m.matchingChanges.length,
                          total: m.changes.length,
                        })
                      : t("generator.noMatch")}
                  </span>
                  <NavigationButton size="default" onClick={() => searchChanges("")}>
                    {t("generator.showEveryChange")}
                  </NavigationButton>
                </div>
              )}
            </>
          ) : (
            <EmptyState title={t("generator.noPlacementChanges")} />
          )}
          <ul className="ui-plain-list">
            {m.matchingChanges.slice(0, offset + 20).map((change) => {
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
                  day: weekdays()[Number(entry.day_of_week) - 1] ?? "",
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
                  metadata={[t(`generator.change.${change.kind}`), a?.teacher_name]
                    .filter(Boolean)
                    .join(", ")}
                  actions={
                    row && (
                      <NavigationButton
                        size="default"
                        data-preview-origin={row.id}
                        onClick={() => locate(row.id, change.after ? "after" : "before", row.id)}
                      >
                        {t("analysis.locate")}
                      </NavigationButton>
                    )
                  }
                >
                  <DetailList
                    layout="columns"
                    items={[
                      { key: "before", label: t("generator.original"), value: term(change.before) },
                      { key: "after", label: t("generator.proposal"), value: term(change.after) },
                    ]}
                  />
                </RecordRow>
              );
            })}
          </ul>
          <MoreRows
            offset={offset}
            total={m.matchingChanges.length}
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
    </section>
  );
}
