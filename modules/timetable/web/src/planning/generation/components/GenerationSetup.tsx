import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";
import type { useGeneration } from "../hooks/useGeneration";

import {
  Button,
  ChoiceGroup,
  ContentColumns,
  DateText,
  DetailList,
  DetailSection,
  DisclosureSummary,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  useTranslation,
  ValueText,
} from "@bod/core";
import { CalendarPlus, CalendarSync, SlidersHorizontal, WandSparkles } from "lucide-react";

import { cs as analysisCs } from "../../../i18n/planning/analysis";
import { GenerationRuleSummary } from "./GenerationRuleSummary";

export function GenerationSetup({
  model,
  m,
  pending,
  onPrepare,
  onCopy,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  m: ReturnType<typeof useGeneration>;
  pending: boolean;
  onPrepare?: (step: string, assignmentId?: string) => void;
  onCopy?: () => void;
}) {
  const { t } = useTranslation("timetable");
  const limits = m.capabilities.data;
  const noGaps = m.workloads.length > 0 && m.workloads.every((row) => row.remaining_periods === 0);
  const lockedInputs = model.data.overview?.plan_editable === false;
  const saved = m.savedProposal;
  const assignmentLabel = (row: (typeof model.assignments)[number]) =>
    t("studio.assignmentLabel", {
      subject: model.subject(row),
      group: model.group(row),
      teacher: model.name(row.teacher_id, "users", t("studio.teacher")),
    });
  return (
    <fieldset disabled={pending || !model.writable} className="ui-stack">
      {(m.capabilities.isError ||
        m.latestRuns.isError ||
        m.readiness.isError ||
        m.shortages.length > 0) && (
        <Panel className="ui-stack">
          {m.capabilities.isError && (
            <ErrorState error={m.capabilities.error} onRetry={m.capabilities.refetch} />
          )}
          {m.latestRuns.isError && (
            <ErrorState error={m.latestRuns.error} onRetry={m.latestRuns.refetch} />
          )}
          {m.readiness.isError && (
            <ErrorState error={m.readiness.error} onRetry={m.readiness.refetch} />
          )}
          {!!m.shortages.length && (
            <div className="ui-stack">
              <p>{t("generator.readinessBlocked")}</p>
              <ul className="ui-plain-list">
                {m.shortages.map((finding) => (
                  <RecordRow
                    key={JSON.stringify(finding)}
                    title={
                      `analysis.${finding.code}` in analysisCs
                        ? t(`analysis.${finding.code}` as "analysis.otherFinding")
                        : t("analysis.otherFinding")
                    }
                  >
                    <ul className="ui-stack">
                      {model.assignments
                        .filter(
                          (assignment) =>
                            finding.teaching_assignment_ids?.includes(String(assignment.id)) ||
                            (finding.resource_type === "assignment" &&
                              finding.resource_id === assignment.id),
                        )
                        .map((assignment) => (
                          <li key={String(assignment.id)}>{model.label(assignment)}</li>
                        ))}
                    </ul>
                  </RecordRow>
                ))}
              </ul>
              {onPrepare && (
                <Button variant="secondary" onClick={() => onPrepare("prepare")}>
                  {t("generator.checkInputs")}
                </Button>
              )}
            </div>
          )}
        </Panel>
      )}
      <ContentColumns layout="paired">
        <Panel className="ui-stack">
          <PanelHeader
            title={t("generator.mode")}
            icon={<WandSparkles size={19} />}
            description={String(model.version.name ?? "")}
          />
          {m.staleStart && <p role="alert">{t("generator.inputsChanged")}</p>}
          {m.staleStart && m.reloadInputs.isError && <ErrorState error={m.reloadInputs.error} />}
          {saved && (
            <RecordRow
              title={t("generator.savedProposal")}
              actions={
                <NavigationButton size="default" onClick={() => m.setRunId(saved.id)}>
                  {t("generator.openRun")}
                </NavigationButton>
              }
            >
              <DateText value={saved.created_at} includeTime />
            </RecordRow>
          )}
          <ChoiceGroup
            layout="methods"
            label={t("generator.mode")}
            value={m.mode}
            onChange={(value) => m.setMode(value as typeof m.mode)}
            options={(limits?.modes ?? [])
              .filter((mode) => mode !== "fill" || !noGaps || m.mode === "fill")
              .map((value) => ({
                value,
                icon:
                  value === "fill" ? (
                    <CalendarPlus size={20} aria-hidden="true" />
                  ) : value === "improve" ? (
                    <SlidersHorizontal size={20} aria-hidden="true" />
                  ) : (
                    <CalendarSync size={20} aria-hidden="true" />
                  ),
                label: t(`generator.${value}`),
                description:
                  value === "fill" && noGaps
                    ? t("generator.allPlaced")
                    : t(`generator.${value}Hint`),
              }))}
          />
          <DetailSection title={t("generator.scope")}>
            {(m.inputs.filtered || m.inputs.assignment || m.scope !== "all") && (
              <ChoiceGroup
                label={t("generator.scope")}
                value={m.scope}
                onChange={m.setScope}
                options={[
                  { value: "all", label: t("generator.all") },
                  ...(m.inputs.filtered
                    ? [
                        {
                          value: "view",
                          label:
                            m.inputs.group && !m.inputs.teacher
                              ? t("workspace.groupGeneration", {
                                  name: model.name(
                                    m.inputs.group,
                                    "teaching_groups",
                                    t("studio.group"),
                                  ),
                                })
                              : t("workspace.viewGeneration"),
                        },
                      ]
                    : []),
                  ...(m.inputs.assignment
                    ? [{ value: "selected", label: t("generator.selected") }]
                    : []),
                ]}
              />
            )}
            {m.scope === "selected" && m.selectedAssignment && (
              <p>{assignmentLabel(m.selectedAssignment)}</p>
            )}
            {m.scope === "view" && m.inputs.teacher && (
              <p>
                {[
                  m.inputs.group &&
                    model.name(m.inputs.group, "teaching_groups", t("studio.group")),
                  model.name(m.inputs.teacher, "users", t("studio.teacher")),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            )}
            {m.scope !== "all" && !m.selectedCount && (
              <p role="status">{t("generator.emptySelection")}</p>
            )}
            {!!m.linkedAssignments.length && (
              <details>
                <DisclosureSummary>
                  {t("generator.linkedAssignments", { count: m.linkedAssignments.length })}
                </DisclosureSummary>
                <p>{t("generator.filteredHint")}</p>
                <ul>
                  {m.linkedAssignments.map((row) => (
                    <li key={String(row.id)}>{assignmentLabel(row)}</li>
                  ))}
                </ul>
              </details>
            )}
            <DetailList
              layout="columns"
              items={[
                { key: "selection", label: t("generator.assignments"), value: m.selectedCount },
                ...m.weekTotals.map(({ id, code, placed, required }) => ({
                  key: id,
                  label:
                    m.weekTotals.length > 1
                      ? t("loads.week", { code })
                      : t("generator.placedLabel"),
                  value:
                    required === null
                      ? t("studio.unknownHours")
                      : t("studio.weekProgress", { placed, required }),
                })),
              ]}
            />
          </DetailSection>
          {m.readiness.isPending || m.capabilities.isPending ? (
            <LoadingState layout="inline">
              {t(m.capabilities.isPending ? "generator.loadingLimits" : "generator.checkingInputs")}
            </LoadingState>
          ) : (
            <p className="text-sm text-(--color-muted-foreground)">{t("generator.simpleHint")}</p>
          )}
          {limits?.max_selected_assignments != null &&
            m.selectedCount > limits.max_selected_assignments && (
              <p role="status">
                {t("generator.selectionLimit", {
                  count: m.selectedCount,
                  max: limits.max_selected_assignments,
                })}
              </p>
            )}
          {!!m.inputProblems.length && (
            <div className="ui-stack">
              <p>{t("generator.inputsTitle")}</p>
              <p>{t("generator.inputsHint")}</p>
              {lockedInputs &&
                m.inputProblems.some((problem) => ["cycle", "teaching"].includes(problem.step)) && (
                  <p>{t("generator.lockedInputs")}</p>
                )}
              <ul className="ui-plain-list">
                {m.inputProblems.map((problem) => (
                  <RecordRow
                    key={`${problem.kind}:${problem.assignmentId ?? ""}`}
                    title={
                      problem.assignmentId
                        ? model.label(
                            model.assignments.find((row) => row.id === problem.assignmentId) ?? {},
                          )
                        : t(`generator.input.${problem.kind}`)
                    }
                    metadata={
                      <>
                        {problem.assignmentId && (
                          <ValueText emphasis tone="warning">
                            {t(`generator.input.${problem.kind}`)}
                          </ValueText>
                        )}
                        {problem.weekIds?.map((id) => (
                          <ValueText key={id} kind="week">
                            {model.weeks.find((row) => row.id === id)?.code}
                          </ValueText>
                        ))}
                      </>
                    }
                    actions={
                      onPrepare && (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            lockedInputs && ["cycle", "teaching"].includes(problem.step) && onCopy
                              ? onCopy()
                              : onPrepare(problem.step, problem.assignmentId)
                          }
                        >
                          {t(
                            lockedInputs && ["cycle", "teaching"].includes(problem.step) && onCopy
                              ? "copy.createAnEditableCopy"
                              : problem.kind === "excess"
                                ? "studio.manual"
                                : "generator.fixInputs",
                          )}
                        </Button>
                      )
                    }
                  />
                ))}
              </ul>
              {!onPrepare && <p>{t("generator.inputsUnavailable")}</p>}
            </div>
          )}
          <div className="page-actions">
            {m.staleStart ? (
              <Button isLoading={m.reloadInputs.isPending} onClick={() => m.reloadInputs.mutate()}>
                {t("commands.reload")}
              </Button>
            ) : (
              <Button
                disabled={!m.valid || !!m.inputProblems.length || (noGaps && m.mode === "fill")}
                isLoading={m.start.isPending}
                onClick={() => m.start.mutate()}
              >
                {t("generator.start")}
              </Button>
            )}
          </div>
        </Panel>
        <Panel className="ui-stack">
          <GenerationRuleSummary
            model={model}
            onEdit={onPrepare ? () => onPrepare("preferences") : undefined}
          />
        </Panel>
      </ContentColumns>
    </fieldset>
  );
}
