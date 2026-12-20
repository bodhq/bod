import type {
  CycleOverview,
  CycleStepDefinition,
  CycleWeekDefinition,
} from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";

import {
  monday,
  useConfirm,
  useRecordCatalog,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { cycleApi } from "../api";
import { type CyclePhase, cyclePhases } from "../cycle";

export interface CycleSequenceOptions {
  plan: Row;
  weeks: Row[];
  steps: Row[];
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void;
}

export function useCycleSequence({
  plan,
  weeks: providedWeeks,
  steps: providedSteps,
  onDirtyChange,
  onSaved,
}: CycleSequenceOptions) {
  const { t } = useTranslation("timetable");
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh(),
    confirm = useConfirm(),
    command = usePlanningCommand();
  const [baseline, setBaseline] = useState<CycleOverview | null>(null);
  const query = useQuery({
    queryKey: [...workspaceKey, "planning-cycle", plan.id],
    queryFn: ({ signal }) => cycleApi.readCycle({ path: { plan_id: String(plan.id) }, signal }),
  });
  const [quickStart, setQuickStart] = useState(!providedWeeks.length),
    [pattern, setPattern] = useState("weekly");
  const [draft, setDraft] = useState<CyclePhase[] | null>(null),
    [anchor, setAnchor] = useState(String(plan.cycle_anchor_monday ?? ""));
  const [editor, setEditor] = useState<{ row?: Row } | null>(null),
    [saved, setSaved] = useState(false);
  useEffect(() => {
    if (query.data && !baseline) {
      setBaseline(query.data);
      setAnchor(query.data.cycle_anchor_monday);
    }
  }, [query.data, baseline]);
  const weeks = baseline?.weeks ?? providedWeeks,
    steps = baseline?.steps ?? providedSteps;
  const phases = draft ?? cyclePhases(steps),
    locked = !!plan.frozen_at;
  const positionsValid = [...steps]
    .sort((a, b) => Number(a.position) - Number(b.position))
    .every((row, index) => Number(row.position) === index + 1);
  const valid =
    (draft !== null || positionsValid) &&
    phases.length > 0 &&
    phases.every(
      (phase) =>
        weeks.some((week) => week.id === phase.weekId) &&
        Number.isInteger(phase.duration) &&
        phase.duration > 0 &&
        phase.duration <= 52,
    ) &&
    !!anchor &&
    monday(anchor) === anchor;
  const dirty =
    draft !== null ||
    anchor !== String(baseline?.cycle_anchor_monday ?? plan.cycle_anchor_monday ?? "");
  const definitions = (rows: Row[] = weeks): CycleWeekDefinition[] =>
    rows.map((row) => ({
      id: String(row.id),
      code: String(row.code),
      name: row.name == null ? null : String(row.name),
    }));
  const write = async (
    weekDefinitions: CycleWeekDefinition[],
    stepDefinitions: CycleStepDefinition[],
  ) => {
    if (locked || !baseline)
      throw new Error(t(locked ? "planner.lockedHint" : "commands.noRevision"));
    const result = await command(
      `cycle:${plan.id}`,
      baseline.revision,
      { cycle_anchor_monday: anchor, weeks: weekDefinitions, steps: stepDefinitions },
      (body) => cycleApi.replaceCycle({ path: { plan_id: String(plan.id) }, body }),
    );
    setBaseline(result);
    setAnchor(result.cycle_anchor_monday);
    setDraft(null);
    setSaved(true);
    setQuickStart(false);
    await refresh();
    return result;
  };
  const prepare = useMutation({
    mutationFn: async () => {
      const codes = pattern === "alternating" ? ["A", "B"] : ["A"];
      return write(
        codes.map((code) => ({ code, name: t("loads.week", { code }) })),
        codes.map((code) => ({ week_code: code, duration_weeks: 1 })),
      );
    },
    onSuccess: () => onSaved?.(),
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!valid) throw new Error(t("copy.selectWeekTypesPositiveDurationsAndThe"));
      return write(
        definitions(),
        phases.map((phase) => ({
          week_code: String(weeks.find((week) => week.id === phase.weekId)?.code),
          duration_weeks: phase.duration,
        })),
      );
    },
    onSuccess: () => onSaved?.(),
  });
  const weekSave = useMutation({
    mutationFn: async ({ body, row }: { body: Row; row?: Row }) => {
      const rows = [
        ...weeks.map((week) => ({ ...week })),
        ...(!row ? [{ id: "", code: body.code, name: body.name, position: body.position }] : []),
      ];
      if (row) {
        const index = rows.findIndex((week) => week.id === row.id);
        if (index >= 0) rows[index] = { ...rows[index], ...body };
      }
      rows.sort((a, b) => Number(a.position) - Number(b.position));
      const defs = definitions(rows).map((def) =>
        def.id ? def : { code: def.code, name: def.name },
      );
      const result = await write(
        defs,
        phases.map((phase) => ({
          week_code: String(rows.find((week) => week.id === phase.weekId)?.code),
          duration_weeks: phase.duration,
        })),
      );
      setEditor(null);
      return result;
    },
  });
  const pending = prepare.isPending || save.isPending || weekSave.isPending;
  useUnsavedChanges(dirty || pending);
  useEffect(() => {
    onDirtyChange?.(dirty || pending);
    return () => onDirtyChange?.(false);
  }, [dirty, pending, onDirtyChange]);
  const reload = () =>
    confirm({
      title: t("commands.reloadTitle"),
      description: t("commands.reloadHint"),
      confirmLabel: t("commands.reload"),
      destructive: true,
      onConfirm: async () => {
        const result = await query.refetch();
        if (result.error) throw result.error;
        if (result.data) {
          setBaseline(result.data);
          setAnchor(result.data.cycle_anchor_monday);
          setDraft(null);
          setSaved(false);
        }
      },
    });
  return {
    getResource,
    quickStart,
    pattern,
    setPattern,
    prepare,
    weeks,
    query,
    weekSave,
    reload,
    refresh,
    draft,
    setDraft,
    anchor,
    setAnchor,
    editor,
    setEditor,
    saved,
    setSaved,
    phases,
    locked,
    positionsValid,
    valid,
    dirty,
    pending,
    change: (value: CyclePhase[]) => {
      setDraft(value);
      setSaved(false);
    },
    save,
    code: (id: string) => String(weeks.find((week) => week.id === id)?.code ?? "?"),
    tone: (id: string) =>
      String(
        Math.max(
          0,
          weeks.findIndex((week) => week.id === id),
        ) % 3,
      ),
  };
}
