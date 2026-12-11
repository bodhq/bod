import type { GenerationPreview, GenerationRequest } from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../editor/hooks/useTimetableStudio";

import {
  useConfirm,
  useQueryValue,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningCommand } from "../../workspace/usePlanningCommand";
import { getSchoolReadiness } from "../analysis/api";
import { analysisCs } from "../analysis/messages";
import { generationApi } from "./api";
import { generationInputProblems } from "./inputs";
import { generationImpact, generationReviewState, generationRisks } from "./review";

export function useGeneration(model: ReturnType<typeof useTimetableStudio>) {
  const runPageSize = 5;
  const { t } = useTranslation("timetable"),
    command = usePlanningCommand(),
    refresh = useWorkspaceRefresh(),
    confirm = useConfirm();
  const [runId, setRunId] = useQueryValue("generationRun"),
    [offset, setOffset] = useState(0),
    [runOffset, setRunOffset] = useState(0);
  const [inputs, setInputs] = useState({
    revision: model.data.overview?.revision ?? "",
    assignment: String(model.selected?.id ?? ""),
    group: model.groupId,
    teacher: model.teacherId,
    viewAssignments: model.visibleAssignments.map((row) => String(row.id)),
    filtered: !!model.groupId || !!model.teacherId,
  });
  const [mode, setMode] = useState<NonNullable<GenerationRequest["mode"]>>(() =>
      model.data.workloads.length > 0 &&
      model.data.workloads.every((row) => row.remaining_periods === 0)
        ? "improve"
        : "fill",
    ),
    [scope, setScope] = useState("all");
  const capabilities = useQuery({
    queryKey: [...workspaceKey, "generation-capabilities"],
    queryFn: ({ signal }) => generationApi.capabilities(signal),
  });
  const limits = capabilities.data;
  const selectedIds =
    scope === "selected" ? [inputs.assignment] : scope === "view" ? inputs.viewAssignments : [];
  const expandedIds = new Set(selectedIds);
  const members = model.planning.rows("teaching_block_members");
  const planBlocks = new Set(
    model.planning
      .rows("teaching_blocks")
      .filter((block) => model.data.weeks.some((week) => week.id === block.cycle_week_id))
      .map((block) => block.id),
  );
  let expanded = true;
  while (expanded && scope !== "all") {
    expanded = false;
    const blocks = new Set(
      members
        .filter(
          (member) =>
            planBlocks.has(member.block_id) &&
            expandedIds.has(String(member.teaching_assignment_id)),
        )
        .map((member) => member.block_id),
    );
    for (const member of members) {
      const id = String(member.teaching_assignment_id);
      if (blocks.has(member.block_id) && !expandedIds.has(id)) {
        expandedIds.add(id);
        expanded = true;
      }
    }
  }
  const selectedCount = scope === "all" ? model.data.assignments.length : expandedIds.size;
  const readiness = useQuery({
    queryKey: [
      ...workspaceKey,
      "generation-readiness",
      model.version.id,
      model.data.overview?.revision,
    ],
    queryFn: async ({ signal }) => {
      const versionId = String(model.version.id);
      const first = await getSchoolReadiness(versionId, 0, signal, { status: "proven_shortage" });
      const findings = [...first.findings];
      while (findings.length < first.total) {
        const page = await getSchoolReadiness(versionId, findings.length, signal, {
          status: "proven_shortage",
        });
        if (page.revision !== first.revision || !page.findings.length)
          throw new Error(t("commands.changed"));
        findings.push(...page.findings);
      }
      return findings;
    },
    enabled: !runId && !!model.data.overview,
  });
  const shortages = (readiness.data ?? []).filter(
    (finding) =>
      scope === "all" ||
      (!!finding.teaching_assignment_ids?.length &&
        finding.teaching_assignment_ids.every((id) => expandedIds.has(id))) ||
      (finding.resource_type === "assignment" &&
        !!finding.resource_id &&
        expandedIds.has(finding.resource_id)),
  );
  const runs = useQuery({
    queryKey: [...workspaceKey, "generation-runs", model.version.id, runPageSize, runOffset],
    queryFn: ({ signal }) =>
      generationApi.runs({
        path: { version_id: String(model.version.id) },
        query: { offset: runOffset, limit: runPageSize },
        signal,
      }),
    refetchInterval: (query) =>
      query.state.data?.some((row) => ["queued", "running"].includes(row.status)) ? 2000 : false,
  });
  const firstPageRuns = useQuery({
    queryKey: [...workspaceKey, "generation-runs", model.version.id, 20, 0],
    queryFn: ({ signal }) =>
      generationApi.runs({
        path: { version_id: String(model.version.id) },
        query: { offset: 0, limit: 20 },
        signal,
      }),
    refetchInterval: (query) =>
      query.state.data?.some((row) => ["queued", "running"].includes(row.status)) ? 2000 : false,
  });
  const latestRuns = firstPageRuns;
  const activeRun = latestRuns.data?.find((row) => ["queued", "running"].includes(row.status));
  const valid =
    latestRuns.isSuccess &&
    !activeRun &&
    !!limits &&
    !capabilities.isError &&
    !!limits.modes?.includes(mode) &&
    readiness.isSuccess &&
    !shortages.length &&
    selectedCount > 0 &&
    selectedCount <= (limits.max_selected_assignments ?? 0) &&
    model.data.weeks.length <= (limits.max_cycle_weeks ?? 0);
  const result = useQuery({
    queryKey: [...workspaceKey, "generation-run", runId, offset],
    queryFn: async ({ signal }) => {
      const page = await generationApi.run({
        path: { run_id: runId },
        query: { offset, limit: 20 },
        signal,
      });
      if (page.run.timetable_version_id !== model.version.id)
        throw new Error(t("commands.noSelection"));
      return page;
    },
    enabled: !!runId,
    refetchInterval: (query) =>
      query.state.data && ["queued", "running"].includes(query.state.data.run.status)
        ? 2000
        : false,
  });
  const [reviewedPreview, setReviewedPreview] = useState<GenerationPreview | null>(null);
  const reviewedResult = reviewedPreview?.result_revision ?? null;
  const canAccept = !!(
    reviewedPreview &&
    result.data?.result &&
    !generationReviewState(
      reviewedPreview,
      result.data.result,
      result.data.result_revision ?? null,
      model.data.overview?.revision,
    ).blocked
  );
  const [intent, setIntent] = useState(() => crypto.randomUUID());
  const acceptanceWarnings = result.data?.result?.acceptance_warnings ?? [];
  const revalidatedCodes = new Set(acceptanceWarnings.map((issue) => issue.code));
  const issues = [
    ...(result.data?.result?.issues ?? []).filter(
      (issue) => issue.severity !== "warning" || !revalidatedCodes.has(issue.code),
    ),
    ...acceptanceWarnings,
  ];
  const start = useMutation({
    mutationFn: async () => {
      if (!valid) throw new Error(t("generator.invalidLimits"));
      const currentRuns = await latestRuns.refetch();
      if (currentRuns.isError) throw currentRuns.error;
      if (currentRuns.data?.some((row) => ["queued", "running"].includes(row.status)))
        throw new Error(t("generator.alreadyActive"));
      return command(
        `generate:${model.version.id}:${intent}`,
        inputs.revision,
        {
          mode,
          teaching_assignment_ids: selectedIds,
        },
        (body) => generationApi.generate({ path: { version_id: String(model.version.id) }, body }),
      );
    },
    onSuccess: async (run) => {
      setIntent(crypto.randomUUID());
      setRunId(run.id);
      setOffset(0);
      await runs.refetch();
    },
  });
  const control = useMutation({
    mutationFn: ({
      action,
      id,
      revision,
      confirmWarnings,
    }: {
      action: "accept" | "cancel" | "restart";
      id: string;
      revision: string;
      confirmWarnings: boolean;
    }) =>
      command(
        `generation:${action}:${id}:${result.data?.run.attempt}`,
        revision,
        action === "accept"
          ? { confirm_warnings: confirmWarnings, result_revision: reviewedResult }
          : {},
        async (body) => {
          const response = await (action === "accept"
            ? generationApi.acceptRun({ path: { run_id: id }, body })
            : action === "cancel"
              ? generationApi.cancelRun({ path: { run_id: id }, body })
              : generationApi.restartRun({ path: { run_id: id }, body }));
          return response.revision;
        },
      ),
    onSuccess: async (revision, variables) => {
      if (variables.action === "accept") {
        setInputs((previous) => ({ ...previous, revision }));
      }
      await refresh();
      await Promise.all([runs.refetch(), result.refetch()]);
    },
  });
  const act = (action: "accept" | "cancel" | "restart") => {
    const run = result.data?.run;
    if (!run) return;
    const acceptance = result.data?.result;
    if (
      action === "accept" &&
      (!canAccept ||
        run.accepted_at ||
        !reviewedResult ||
        reviewedResult !== result.data?.result_revision)
    )
      return;
    const send = () =>
      control.mutateAsync({
        action,
        id: run.id,
        confirmWarnings: action === "accept" && !!acceptance?.confirmation_required,
        revision:
          action === "cancel" ? (model.data.overview?.revision ?? run.revision) : run.revision,
      });
    if (action === "accept" && reviewedPreview) {
      const impact = generationImpact(reviewedPreview);
      const risks = generationRisks(reviewedPreview.issues);
      const unknown = risks.unknown.length > 0 || !acceptance?.verification_complete;
      const riskNames = [...new Set(risks.unknown.map((issue) => issue.code))].map((code) => {
        const key = `analysis.${code}`;
        return key in analysisCs ? t(key as "analysis.otherFinding") : t("analysis.otherFinding");
      });
      confirm({
        title: t("generator.accept"),
        description: t("generator.acceptDescription", {
          impact: t("generator.acceptImpact", {
            version: String(model.version.name ?? ""),
            ...impact,
          }),
          conditions:
            unknown && riskNames.length
              ? t("generator.acceptRiskConditions", { risks: riskNames.join(", ") })
              : t(
                  unknown
                    ? "generator.acceptLimitedHint"
                    : risks.preferences.length
                      ? "generator.acceptPreferencesHint"
                      : "generator.acceptHint",
                ),
        }),
        tone: unknown ? "warning" : undefined,
        confirmLabel: t("generator.accept"),
        onConfirm: send,
      });
    } else void send().catch(() => {});
  };
  return {
    inputProblems: generationInputProblems(
      model.data.overview,
      mode,
      scope === "all" ? undefined : [...expandedIds],
    ),
    capabilities,
    canAccept,
    reviewedResult,
    setReviewedPreview,
    reviewedPreview,
    readiness,
    shortages,
    selectedCount,
    valid,
    runs,
    latestRuns,
    activeRun,
    newDraft: () => {
      setRunId("");
      setReviewedPreview(null);
      setRunOffset(0);
      setInputs((previous) => ({ ...previous, revision: model.data.overview?.revision ?? "" }));
      setIntent(crypto.randomUUID());
      start.reset();
      control.reset();
    },
    result,
    issues,
    runId,
    setRunId: (id: string) => {
      setRunId(id);
      setReviewedPreview(null);
      setOffset(0);
    },
    offset,
    setOffset,
    runPageSize,
    runOffset,
    setRunOffset,
    mode,
    setMode,
    scope,
    setScope,
    inputs,
    start,
    control,
    act,
  };
}
