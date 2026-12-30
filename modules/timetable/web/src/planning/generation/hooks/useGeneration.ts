import type {
  GenerationPreview,
  GenerationRequest,
  GenerationRunRead,
} from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  useConfirm,
  usePagedRows,
  useQueryValue,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createElement, useEffect, useState } from "react";

import { cs as analysisCs } from "../../../i18n/planning/analysis";
import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { getSchoolReadiness } from "../../analysis/api";
import { versionQueries } from "../../versions/queries";
import { generationApi } from "../api";
import { GenerationConfirmation } from "../components/GenerationConfirmation";
import { generationInputProblems } from "../inputs";
import {
  generationImpact,
  generationReviewState,
  generationRisks,
  matchesGeneration,
} from "../review";
import { generationActive } from "../status";

export function useGeneration(model: ReturnType<typeof useTimetableStudio>) {
  const recentLimit = 20;
  const { t } = useTranslation("timetable"),
    command = usePlanningCommand(),
    refresh = useWorkspaceRefresh(),
    confirm = useConfirm();
  const [runId, setRunId] = useQueryValue("generationRun");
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
  const [budget, setBudget] = useState("auto");
  const budgets = [1, 5, 15, 30].filter(
    (minutes) => minutes * 60 <= (limits?.max_time_limit_seconds ?? 0),
  );
  const selectedIds =
    scope === "selected"
      ? [inputs.assignment].filter(Boolean)
      : scope === "view"
        ? inputs.viewAssignments
        : [];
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
  const directIds = new Set(selectedIds);
  const linkedAssignments = model.assignments.filter(
    (row) => expandedIds.has(String(row.id)) && !directIds.has(String(row.id)),
  );
  const workloads = model.data.workloads.filter(
    (row) => scope === "all" || expandedIds.has(row.teaching_assignment_id),
  );
  const weekTotals = model.weeks.map((week) => {
    const rows = workloads.filter((row) => row.cycle_week_id === week.id);
    const known =
      rows.length === selectedCount && rows.every((row) => row.required_periods != null);
    return {
      id: String(week.id),
      remaining: known
        ? rows.reduce(
            (total, row) =>
              total + Math.max(0, (row.required_periods ?? 0) - row.scheduled_periods),
            0,
          )
        : null,
      code: String(week.code),
      placed: rows.reduce((total, row) => total + row.scheduled_periods, 0),
      required: known ? rows.reduce((total, row) => total + (row.required_periods ?? 0), 0) : null,
    };
  });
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
    enabled: model.writable && !runId && !!model.data.overview,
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
  const runList = (offset: number, limit: number) => ({
    queryKey: [...workspaceKey, "generation-runs", model.version.id, limit, offset],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      generationApi.runs({
        path: { version_id: String(model.version.id) },
        query: { offset, limit },
        signal,
      }),
  });
  const runs = usePagedRows<GenerationRunRead>(
    (offset) => ({
      ...runList(offset, recentLimit),
      refetchInterval: (query) =>
        !runId && query.state.data?.some(generationActive) ? 4000 : false,
    }),
    recentLimit,
  );
  const latestRuns = runs;
  const activeRun = runs.data?.find(generationActive);
  const revision = model.data.overview?.revision;
  const savedProposal = latestRuns.data?.find(
    (row) =>
      row.revision === revision &&
      !row.accepted_at &&
      row.has_result &&
      !generationActive(row) &&
      row.status !== "failed" &&
      row.status !== "infeasible",
  );
  // pri navratu do generatoru navazeme na bezici vypocet tehoz navrhu
  useEffect(() => {
    if (!runId && activeRun && !latestRuns.isFetching) setRunId(activeRun.id);
  }, [runId, activeRun, latestRuns.isFetching, setRunId]);
  const inputProblems = generationInputProblems(
    model.data.overview,
    mode,
    scope === "all" ? undefined : [...expandedIds],
  );
  const noGaps = workloads.length > 0 && workloads.every((row) => row.remaining_periods === 0);
  const valid =
    model.writable &&
    (budget === "auto" || budgets.includes(Number(budget))) &&
    !inputProblems.length &&
    !(mode === "fill" && noGaps) &&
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
    queryKey: [...workspaceKey, "generation-run", runId, model.version.id],
    queryFn: async ({ signal }) => {
      const page = await generationApi.run({
        path: { run_id: runId },
        query: { offset: 0, limit: 1 },
        signal,
      });
      if (page.run.id !== runId || page.run.timetable_version_id !== model.version.id)
        throw new Error(t("commands.noSelection"));
      return page;
    },
    enabled: !!runId,
    refetchInterval: (query) =>
      query.state.data && generationActive(query.state.data.run) ? 2000 : false,
  });
  const client = useQueryClient();
  const current = result.data?.run;
  useEffect(() => {
    if (!current || generationActive(current) || activeRun?.id !== current.id) return;
    client.setQueriesData<GenerationRunRead[]>(
      { queryKey: [...workspaceKey, "generation-runs", model.version.id] },
      (rows) =>
        rows?.map((row) =>
          row.id === current.id && row.attempt <= current.attempt && generationActive(row)
            ? current
            : row,
        ),
    );
  }, [activeRun?.id, client, current, model.version.id]);
  const [reviewedPreview, setReviewedPreview] = useState<GenerationPreview | null>(null);
  const reviewedResult = reviewedPreview?.result_revision ?? null;
  const canAccept = !!(
    reviewedPreview &&
    matchesGeneration(reviewedPreview, runId, String(model.version.id)) &&
    result.data?.result &&
    !generationReviewState(
      reviewedPreview,
      result.data.result,
      result.data.result_revision ?? null,
      model.data.overview?.revision,
    ).blocked
  );
  const [intent, setIntent] = useState(() => crypto.randomUUID());
  const start = useMutation({
    mutationFn: async () => {
      if (!valid) throw new Error(t("generator.invalidLimits"));
      const currentRuns = await latestRuns.refetch();
      if (currentRuns.isError) throw currentRuns.error;
      const existing = currentRuns.data?.find(generationActive);
      if (existing) return existing;
      return command(
        `generate:${model.version.id}:${intent}`,
        inputs.revision,
        {
          mode,
          ...(budget === "auto" ? {} : { time_limit_seconds: Number(budget) * 60 }),
          teaching_assignment_ids: selectedIds,
        },
        (body) => generationApi.generate({ path: { version_id: String(model.version.id) }, body }),
      );
    },
    onError: async (error) => {
      if ("reason" in error && error.reason === "generation_already_active")
        await latestRuns.refetch();
    },
    onSuccess: async (run) => {
      setIntent(crypto.randomUUID());
      setRunId(run.id);

      await latestRuns.refetch();
    },
  });
  const staleStart =
    start.isError && "reason" in start.error && start.error.reason === "stale_revision";
  const reloadInputs = useMutation({
    retry: false,
    mutationFn: async () => {
      await refresh();
      return client.fetchQuery(versionQueries.overview(String(model.version.id)));
    },
    onSuccess: (overview) => {
      const currentIds = new Set(overview.assignments.map((row) => row.teaching_assignment_id));
      // pri obnove nesmime bez souhlasu rozsirit vyber na celou variantu
      setInputs((previous) => ({
        ...previous,
        revision: overview.revision,
        viewAssignments: previous.viewAssignments.filter((id) => currentIds.has(id)),
        assignment: currentIds.has(previous.assignment) ? previous.assignment : "",
      }));
      setIntent(crypto.randomUUID());
      start.reset();
    },
  });
  const control = useMutation({
    mutationFn: ({
      action,
      id,
      revision,
      confirmWarnings,
      resultRevision,
    }: {
      action: "accept" | "cancel" | "restart";
      id: string;
      revision: string;
      confirmWarnings: boolean;
      resultRevision: string | null;
    }) => {
      const key = `generation:${action}:${id}:${result.data?.run.attempt}`;
      const path = { run_id: id };
      if (action === "accept") {
        if (!resultRevision) throw new Error(t("generator.resultChanged"));
        return command(
          key,
          revision,
          { confirm_warnings: confirmWarnings, result_revision: resultRevision },
          async (body) => (await generationApi.acceptRun({ path, body })).revision,
        );
      }
      return command(key, revision, {}, async (body) => {
        const response = await (action === "cancel"
          ? generationApi.cancelRun({ path, body })
          : generationApi.restartRun({ path, body }));
        return response.revision;
      });
    },
    onSuccess: async (revision, variables) => {
      if (variables.action === "accept") {
        setInputs((previous) => ({ ...previous, revision }));
        await refresh();
        return;
      }
      await Promise.all([
        client.invalidateQueries({
          queryKey: [...workspaceKey, "generation-runs", model.version.id],
        }),
        client.invalidateQueries({ queryKey: [...workspaceKey, "generation-run", variables.id] }),
        client.invalidateQueries({
          queryKey: [...workspaceKey, "generation-preview", variables.id],
        }),
      ]);
    },
  });
  const act = (action: "accept" | "cancel" | "restart") => {
    const run = result.data?.run;
    if (!run || control.isPending || !model.writable) return;
    const acceptance = result.data?.result;
    if (
      action === "accept" &&
      (result.isError ||
        !canAccept ||
        run.accepted_at ||
        !reviewedResult ||
        reviewedResult !== result.data?.result_revision)
    )
      return;
    const send = () =>
      control.mutateAsync({
        action,
        id: run.id,
        resultRevision: reviewedResult,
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
      const missingRooms = acceptance?.quality_history?.at(-1)?.missing_rooms ?? 0;
      confirm({
        title: t("generator.accept"),
        description: t("generator.targetDraft", { version: String(model.version.name ?? "") }),
        details: createElement(GenerationConfirmation, {
          impact,
          missingRooms,
          warning: unknown,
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
        tone: unknown || missingRooms > 0 ? "warning" : undefined,
        confirmLabel: t("generator.accept"),
        onConfirm: send,
      });
    } else void send().catch(() => {});
  };
  return {
    budget,
    budgets,
    setBudget,
    inputProblems,
    noGaps,
    capabilities,
    canAccept,
    reviewedResult,
    setReviewedPreview,
    reviewedPreview,
    readiness,
    shortages,
    selectedCount,
    workloads,
    weekTotals,
    linkedAssignments,
    selectedAssignment: model.assignments.find((row) => row.id === inputs.assignment),
    valid,
    runs,
    latestRuns,
    activeRun,
    savedProposal,
    revision,
    newDraft: () => {
      setRunId("");
      setReviewedPreview(null);

      setInputs((previous) => ({ ...previous, revision: model.data.overview?.revision ?? "" }));
      setIntent(crypto.randomUUID());
      start.reset();
      control.reset();
    },
    result,
    runId,
    setRunId: (id: string) => {
      control.reset();
      start.reset();
      setRunId(id);
      setReviewedPreview(null);
    },

    mode,
    setMode,
    scope,
    setScope,
    inputs,
    start,
    staleStart,
    reloadInputs,
    control,
    act,
  };
}
