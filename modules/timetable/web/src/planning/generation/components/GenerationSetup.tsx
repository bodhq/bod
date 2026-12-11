import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";
import type { useGeneration } from "../useGeneration";

import {
  Badge,
  Button,
  ChoiceGroup,
  ContentColumns,
  DetailList,
  DetailSection,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  RecordRow,
  useTranslation,
} from "@bod/core";

import { analysisCs } from "../../analysis/messages";
import { GenerationRuleSummary } from "./GenerationRuleSummary";

export function GenerationSetup({
  model,
  m,
  pending,
  active,
  onPrepare,
  onCopy,
  onOpenRun,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  m: ReturnType<typeof useGeneration>;
  pending: boolean;
  active: boolean;
  onPrepare?: (step: string, assignmentId?: string) => void;
  onCopy?: () => void;
  onOpenRun: () => void;
}) {
  const { t } = useTranslation("timetable");
  const limits = m.capabilities.data;
  const lockedInputs = model.data.overview?.plan_editable === false;
  return (
    <fieldset disabled={pending || !model.writable} className="ui-stack">
      {(m.capabilities.isPending ||
        m.capabilities.isError ||
        m.activeRun ||
        m.latestRuns.isError ||
        m.readiness.isPending ||
        m.readiness.isError ||
        m.shortages.length > 0) && (
        <Panel className="ui-stack">
          {m.capabilities.isPending && (
            <LoadingState layout="inline">{t("generator.loadingLimits")}</LoadingState>
          )}
          {m.capabilities.isError && (
            <ErrorState error={m.capabilities.error} onRetry={m.capabilities.refetch} />
          )}
          {m.activeRun && (
            <DetailSection
              title={t("generator.activeTitle")}
              actions={
                <Button
                  onClick={() => {
                    if (!m.activeRun) return;
                    m.setRunId(m.activeRun.id);
                    onOpenRun();
                  }}
                >
                  {t("generator.openActive")}
                </Button>
              }
            >
              <p>{t("generator.alreadyActive")}</p>
            </DetailSection>
          )}
          {m.latestRuns.isError && (
            <ErrorState error={m.latestRuns.error} onRetry={m.latestRuns.refetch} />
          )}
          {m.readiness.isPending && (
            <LoadingState layout="inline">{t("generator.checkingInputs")}</LoadingState>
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
            title={t("generator.open")}
            description={t("generator.simpleHint")}
            actions={
              <Button
                disabled={!m.valid || active || !!m.inputProblems.length}
                isLoading={m.start.isPending}
                onClick={() => m.start.mutate()}
              >
                {t("generator.start")}
              </Button>
            }
          />
          <DetailSection title={t("generator.mode")}>
            <ChoiceGroup
              layout="list"
              label={t("generator.mode")}
              value={m.mode}
              onChange={(value) => m.setMode(value as typeof m.mode)}
              options={(limits?.modes ?? []).map((value) => ({
                value,
                label: t(`generator.${value}`),
                description: t(`generator.${value}Hint`),
              }))}
            />
          </DetailSection>
          <DetailSection title={t("generator.scope")}>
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
            {m.scope !== "all" && <p>{t("generator.filteredHint")}</p>}
            <DetailList
              items={[
                { key: "selection", label: t("generator.assignments"), value: m.selectedCount },
              ]}
            />
          </DetailSection>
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
                        <Badge kind="status" tone="warning">
                          {t(`generator.input.${problem.kind}`)}
                        </Badge>
                        {problem.weekIds?.map((id) => (
                          <Badge key={id} kind="week">
                            {model.weeks.find((row) => row.id === id)?.code}
                          </Badge>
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
