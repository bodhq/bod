import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";
import type { useGeneration } from "../hooks/useGeneration";

import {
  Button,
  ChoiceGroup,
  ContentColumns,
  DateText,
  DetailSection,
  Dialog,
  ErrorState,
  InfoButton,
  InlineNotice,
  LoadingState,
  Panel,
  PanelHeader,
  ProgressMeter,
  RecordRow,
  Select,
  Skeleton,
  Stack,
  SupportingText,
  useTranslation,
  ValueText,
} from "@bod/core";
import { CalendarPlus, CalendarSync, SlidersHorizontal, WandSparkles } from "lucide-react";
import { useState } from "react";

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
  const [rulesOpen, setRulesOpen] = useState(false);
  const lockedInputs = model.data.overview?.plan_editable === false;
  const saved = m.savedProposal;
  const assignmentLabel = (row: (typeof model.assignments)[number]) =>
    t("studio.assignmentLabel", {
      subject: model.subject(row),
      group: model.group(row),
      teacher: model.name(row.teacher_id, "users", t("studio.teacher")),
    });
  return (
    <Stack>
      <PanelHeader
        variant="page"
        title={t("generator.open")}
        description={model.writable ? t("generator.simpleHint") : t("generator.previewHint")}
        actions={
          <InfoButton label={t("generator.rulesTitle")} onClick={() => setRulesOpen(true)} />
        }
      />
      {rulesOpen && (
        <Dialog
          open
          showCancel
          title={t("generator.rulesTitle")}
          onClose={() => setRulesOpen(false)}
        >
          <GenerationRuleSummary
            model={model}
            onEdit={onPrepare && model.writable ? () => onPrepare("preferences") : undefined}
          />
        </Dialog>
      )}
      {!model.writable && (
        <InlineNotice
          kind="locked"
          title={t("generator.readOnly")}
          description={t(onCopy ? "studio.readOnlyHint" : "generator.readOnlyHint")}
          actions={onCopy && <Button onClick={onCopy}>{t("copy.createAnEditableCopy")}</Button>}
        />
      )}
      {saved && (
        <Panel surface="card">
          <ul className="ui-plain-list">
            <RecordRow
              title={t("generator.savedProposal")}
              actions={
                <Button variant="secondary" disabled={pending} onClick={() => m.setRunId(saved.id)}>
                  {t("generator.openRun")}
                </Button>
              }
            >
              <DateText value={saved.created_at} includeTime />
            </RecordRow>
          </ul>
        </Panel>
      )}
      {model.writable && (
        <>
          <ContentColumns layout="paired">
            <Panel surface="card" stack="compact">
              <PanelHeader title={t("generator.scope")} />
              {(m.inputs.filtered || m.inputs.assignment || m.scope !== "all") && (
                <ChoiceGroup
                  variant="filter"
                  disabled={pending}
                  layout="grid"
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
              {!m.selectedCount && <p role="status">{t("generator.emptySelection")}</p>}
              {!!m.linkedAssignments.length && (
                <DetailSection
                  title={t("generator.linkedAssignments", { count: m.linkedAssignments.length })}
                >
                  <SupportingText>{t("generator.filteredHint")}</SupportingText>
                  <ul>
                    {m.linkedAssignments.map((row) => (
                      <li key={String(row.id)}>{assignmentLabel(row)}</li>
                    ))}
                  </ul>
                </DetailSection>
              )}
              <div className="generation-coverage">
                <SupportingText>{t("generator.assignments")}</SupportingText>
                <ValueText emphasis>{m.selectedCount}</ValueText>
              </div>
              {m.weekTotals.map(({ id, code, placed, required, remaining }) => {
                const label =
                  m.weekTotals.length > 1 ? t("loads.week", { code }) : t("generator.placedLabel");
                return (
                  <Stack key={id} spacing="label">
                    <div className="generation-coverage">
                      <SupportingText>{label}</SupportingText>
                      <ValueText emphasis>
                        {required === null
                          ? t("studio.unknownHours")
                          : t("generator.placedValue", { placed, required })}
                      </ValueText>
                    </div>
                    {required !== null && required > 0 && (
                      <>
                        <ProgressMeter label={label} value={placed} max={required} />
                        <div className="generation-coverage">
                          <SupportingText>{t("generator.remainingPeriods")}</SupportingText>
                          <ValueText emphasis>{remaining}</ValueText>
                        </div>
                      </>
                    )}
                  </Stack>
                );
              })}
            </Panel>
            <Panel surface="card" stack="compact">
              <PanelHeader title={t("generator.mode")} icon={<WandSparkles size={19} />} />
              {m.capabilities.isPending ? (
                <LoadingState
                  placeholder={
                    <Stack spacing="compact">
                      <Skeleton variant="control" />
                      <Skeleton variant="control" />
                      <Skeleton variant="control" />
                    </Stack>
                  }
                >
                  {t("generator.loadingLimits")}
                </LoadingState>
              ) : (
                !!limits?.modes?.length && (
                  <ChoiceGroup
                    layout="methods"
                    disabled={pending}
                    label={t("generator.mode")}
                    value={m.mode}
                    onChange={(value) => m.setMode(value as typeof m.mode)}
                    options={(limits?.modes ?? []).map((value) => ({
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
                        value === "fill" && m.noGaps
                          ? t("generator.allPlaced")
                          : t(`generator.${value}Hint`),
                    }))}
                  />
                )
              )}
              {m.budgets.length > 0 && (
                <Stack spacing="label">
                  <Select
                    label={t("generator.budget")}
                    value={m.budget}
                    onValueChange={m.setBudget}
                    disabled={pending}
                  >
                    <option value="auto">{t("generator.automaticBudget")}</option>
                    {m.budgets.map((minutes) => (
                      <option key={minutes} value={String(minutes)}>
                        {t("generator.minutes", { minutes })}
                      </option>
                    ))}
                  </Select>
                  <SupportingText>
                    {t(m.budget === "auto" ? "generator.automaticHint" : "generator.budgetHint")}
                  </SupportingText>
                </Stack>
              )}
              {!!limits?.modes?.length && !limits.modes.includes(m.mode) && (
                <SupportingText tone="warning">{t("generator.chooseMode")}</SupportingText>
              )}
              {m.staleStart && <p role="alert">{t("generator.inputsChanged")}</p>}
              {m.staleStart && m.reloadInputs.isError && (
                <ErrorState error={m.reloadInputs.error} />
              )}
              {m.readiness.isPending && !m.capabilities.isPending ? (
                <LoadingState layout="inline">{t("generator.checkingInputs")}</LoadingState>
              ) : null}
              {m.capabilities.isSuccess &&
              (!limits?.max_cycle_weeks ||
                !limits.max_selected_assignments ||
                !limits.modes?.length) ? (
                <ErrorState
                  title={t("generator.limitsUnavailable")}
                  onRetry={m.capabilities.refetch}
                />
              ) : limits?.max_cycle_weeks && model.data.weeks.length > limits.max_cycle_weeks ? (
                <ValueText tone="warning">
                  {t("generator.weekLimit", {
                    count: model.data.weeks.length,
                    max: limits.max_cycle_weeks,
                  })}
                </ValueText>
              ) : null}
              {limits?.max_selected_assignments != null &&
                m.selectedCount > limits.max_selected_assignments && (
                  <p role="status">
                    {t("generator.selectionLimit", {
                      count: m.selectedCount,
                      max: limits.max_selected_assignments,
                    })}
                  </p>
                )}
              {(m.inputProblems.length > 0 || m.shortages.length > 0) && (
                <SupportingText tone="warning">{t("generator.inputsTitle")}</SupportingText>
              )}
              <div className="page-actions">
                {m.staleStart ? (
                  <Button
                    isLoading={m.reloadInputs.isPending}
                    onClick={() => m.reloadInputs.mutate()}
                  >
                    {t("commands.reload")}
                  </Button>
                ) : (
                  <Button
                    disabled={!m.valid || pending}
                    isLoading={m.start.isPending}
                    onClick={() => m.start.mutate()}
                  >
                    {t("generator.start")}
                  </Button>
                )}
              </div>
            </Panel>
          </ContentColumns>
          {(m.capabilities.isError || m.readiness.isError || m.shortages.length > 0) && (
            <Panel stack>
              {m.capabilities.isError && (
                <ErrorState error={m.capabilities.error} onRetry={m.capabilities.refetch} />
              )}
              {m.readiness.isError && (
                <ErrorState error={m.readiness.error} onRetry={m.readiness.refetch} />
              )}
              {!!m.shortages.length && (
                <Stack>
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
                </Stack>
              )}
            </Panel>
          )}
          {!!m.inputProblems.length && (
            <Stack>
              <p>{t("generator.inputsTitle")}</p>
              <SupportingText>{t("generator.inputsHint")}</SupportingText>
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
            </Stack>
          )}
        </>
      )}
    </Stack>
  );
}
