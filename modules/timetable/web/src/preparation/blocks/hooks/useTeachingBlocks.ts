import type { Row } from "@bod/core";

import { zBlockWrite } from "@bod/api-client/zod.gen";
import {
  clampPageOffset,
  collectPages,
  listRows,
  PAGE_SIZE,
  removeRow,
  request,
  resourcePath,
  rowLabel,
  searchText,
  useRecordCatalog,
  useRecordData,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { usePlanningData } from "../../../workspace/hooks/usePlanningData";
import { cycleApi } from "../../cycles/api";
import { useTeachingPlanData } from "../../teaching-loads/hooks/useTeachingPlanData";
import { blockApi } from "../api";

export type TeachingBlockDraft = {
  id: string;
  name: string;
  weekId: string;
  members: string[];
  revision: string;
  initial: string;
};

const memberSchema = zBlockWrite.shape.teaching_assignment_ids.toJSONSchema();
const memberLimit = memberSchema.maxItems ?? Infinity;
const memberMinimum = memberSchema.minItems ?? 0;
const nameLimit = zBlockWrite.shape.name.maxLength ?? undefined;

const fingerprint = (name: string, members: string[]) =>
  JSON.stringify([name, [...members].sort()]);

export function useTeachingBlocks(planId: string) {
  const { t } = useTranslation("timetable");
  const { getResource } = useRecordCatalog();
  const command = usePlanningCommand(),
    refresh = useWorkspaceRefresh();
  const plan = useTeachingPlanData(planId);
  const records = useRecordData(["teaching_blocks", "teaching_block_members"]);
  const planning = usePlanningData({ collections: ["subjects", "teaching_groups"] });
  const [weekId, setWeekId] = useState("");
  const [editor, setEditor] = useState<TeachingBlockDraft | null>(null);
  const weeks = plan.weeks.filter((week) => week.teaching_plan_id === planId);
  const week = weeks.find((row) => row.id === weekId) ?? weeks[0];
  const blocks = records
    .rows("teaching_blocks")
    .filter((block) => block.cycle_week_id === week?.id);
  const members = records.rows("teaching_block_members");
  const label = (id: unknown, collection: string) => {
    const row = planning.rows(collection).find((row) => row.id === id);
    return row ? rowLabel(row) : t("analysis.unknown");
  };
  const assignmentFacts = (assignment: Row) => ({
    subject: label(assignment.subject_id, "subjects"),
    group: label(assignment.group_id, "teaching_groups"),
    teacher: label(assignment.teacher_id, "users"),
  });
  const assignmentLabel = (assignment: Row) =>
    t("studio.assignmentLabel", assignmentFacts(assignment));
  const [search, setSearch] = useState("");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  const terms = searchText(search).split(/\s+/).filter(Boolean);
  const matches = editor
    ? plan.assignments.filter((assignment) => {
        if (selectedOnly && !editor.members.includes(String(assignment.id))) return false;
        if (!terms.length) return true;
        const text = searchText(assignmentLabel(assignment));
        return terms.every((term) => text.includes(term));
      })
    : [];
  const pageOffset = clampPageOffset(offset, matches.length, PAGE_SIZE);
  const open = useMutation({
    mutationFn: async (block?: Row) => {
      const before = await cycleApi.readCycle({ path: { plan_id: planId } });
      const [fresh, rows] = block
        ? await Promise.all([
            request<Row>("GET", resourcePath(getResource("teaching_blocks"), block)),
            collectPages((offset) =>
              listRows(getResource("teaching_block_members"), offset, undefined, {
                block_id: String(block.id),
              }),
            ),
          ])
        : [null, []];
      const after = await cycleApi.readCycle({ path: { plan_id: planId } });
      if (before.revision !== after.revision) throw new Error(t("commands.changed"));
      const name = String(fresh?.name ?? "");
      const selected = rows.map((row) => String(row.teaching_assignment_id));
      return {
        id: String(fresh?.id ?? crypto.randomUUID()),
        name,
        members: selected,
        weekId: String(fresh?.cycle_week_id ?? week?.id ?? ""),
        revision: after.revision,
        initial: fingerprint(name, selected),
      };
    },
    onSuccess: (draft) => {
      save.reset();
      setOffset(0);
      setSearch("");
      setSelectedOnly(false);
      setEditor(draft);
    },
  });
  const valid =
    !!editor &&
    zBlockWrite.shape.name.safeParse(editor.name.trim()).success &&
    editor.members.length >= memberMinimum &&
    editor.members.length <= memberLimit;
  const save = useMutation({
    mutationFn: async () => {
      if (!editor || !valid) throw new Error(t("blocks.invalid"));
      return command(
        `block:${editor.id}`,
        editor.revision,
        {
          name: editor.name.trim(),
          cycle_week_id: editor.weekId,
          teaching_assignment_ids: editor.members,
        },
        (body) => blockApi.saveBlock(editor.id, body),
      );
    },
    onSuccess: async () => {
      setEditor(null);
      await refresh();
      await records.retry();
    },
  });
  const remove = useMutation({
    mutationFn: (block: Row) => removeRow(getResource("teaching_blocks"), block),
    onSuccess: async () => {
      await refresh();
      await records.retry();
    },
  });
  return {
    plan,
    weeks,
    week,
    setWeekId,
    blocks,
    members,
    planning,
    records,
    assignmentLabel,
    assignmentFacts,
    memberLimit,
    memberMinimum,
    nameLimit,
    valid,
    search,
    filterSearch: (value: string) => {
      setOffset(0);
      setSearch(value);
    },
    selectedOnly,
    filterSelection: (value: boolean) => {
      setOffset(0);
      setSelectedOnly(value);
      setSearch("");
    },
    visibleAssignments: matches.slice(0, pageOffset + PAGE_SIZE),
    continuation: {
      offset: pageOffset,
      pageSize: PAGE_SIZE,
      total: matches.length,
      onChange: setOffset,
    },
    open,
    editor,
    setEditor,
    save,
    remove,
    dirty: !!editor && fingerprint(editor.name, editor.members) !== editor.initial,
    occupied: new Set(
      members
        .filter(
          (member) => member.cycle_week_id === editor?.weekId && member.block_id !== editor?.id,
        )
        .map((member) => String(member.teaching_assignment_id)),
    ),
    loading: plan.loading || records.loading || planning.loading,
    error:
      plan.error ??
      (records.errors.length || planning.errors.length ? new Error(t("planner.error")) : null),
    retry: () => Promise.all([plan.retry(), records.retry(), planning.retry()]),
  };
}
