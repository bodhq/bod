import type {
  OccurrenceMapping,
  ReplacementPreview,
  TimetableVersionsRead,
  VersionOverview,
} from "@bod/api-client";

import {
  request,
  useConfirm,
  useRecordOptions,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningCommand } from "../../workspace/usePlanningCommand";

export function useReplacement(overview: VersionOverview, onClose: () => void) {
  const { t } = useTranslation("timetable");
  const { t: coreT } = useTranslation();
  const confirm = useConfirm();
  const plans = useRecordOptions("teaching_plans");
  const versions = useRecordOptions("timetable_versions");
  const [selected, setSelected] = useState("");
  const [mappings, setMappings] = useState<OccurrenceMapping[]>([]);
  const [retired, setRetired] = useState<string[]>([]);
  const [targetDates, setTargetDates] = useState<Record<string, string>>({});
  const [offset, setOffset] = useState(0);
  const [acknowledged, setAcknowledged] = useState("");
  const dirty = mappings.length > 0 || retired.length > 0 || Object.keys(targetDates).length > 0;
  const refresh = useWorkspaceRefresh();
  const command = usePlanningCommand();
  const choices = versions.rows.filter(
    (version) =>
      version.status === "published" &&
      version.id !== overview.version.id &&
      plans.rows.some(
        (plan) =>
          plan.id === version.teaching_plan_id &&
          plan.school_year_id === overview.plan.school_year_id,
      ) &&
      (!version.valid_to ||
        !overview.version.valid_from ||
        String(version.valid_to) > overview.version.valid_from) &&
      (!overview.version.valid_to ||
        !version.valid_from ||
        String(version.valid_from) < overview.version.valid_to),
  );
  const original = choices.find((version) => version.id === selected) ?? choices[0];
  const body = {
    original_version_id: String(original?.id ?? ""),
    mappings,
    retire_occurrence_ids: retired,
  };
  const preview = useQuery({
    queryKey: [...workspaceKey, "replacement-preview", overview.version.id, body],
    queryFn: ({ signal }) =>
      request<ReplacementPreview>(
        "POST",
        `/api/v1/timetable/timetable-versions/${overview.version.id}/replacement-preview`,
        { body, signal },
      ),
    enabled: !!original,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const save = useMutation({
    retry: false,
    mutationFn: async () => {
      const result = preview.data;
      if (!result?.can_confirm || preview.isFetching || acknowledged !== result.preview_revision)
        throw new Error(t("replacement.acknowledge"));
      return command(
        `replace-published:${overview.version.id}`,
        result.revision,
        { ...body, expected_preview_revision: result.preview_revision },
        (payload) =>
          request<TimetableVersionsRead>(
            "POST",
            `/api/v1/timetable/timetable-versions/${overview.version.id}/replace-published-command`,
            { body: payload },
          ),
      );
    },
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  const choose = (id: string, value: string, date: string) => {
    setMappings((current) => [
      ...current.filter((item) => item.lesson_occurrence_id !== id),
      ...(value && value !== "retire"
        ? [{ lesson_occurrence_id: id, timetable_entry_id: value, scheduled_date: date }]
        : []),
    ]);
    setRetired((current) => [
      ...current.filter((item) => item !== id),
      ...(value === "retire" ? [id] : []),
    ]);
  };
  const requiredIds = [
    ...new Set([
      ...(preview.data?.mapping_candidates.map((item) => item.lesson_occurrence_id) ?? []),
      ...mappings.map((item) => item.lesson_occurrence_id),
      ...retired,
      ...Object.keys(targetDates),
    ]),
  ];
  return {
    plans,
    versions,
    choices,
    original,
    preview,
    save,
    mappings,
    retired,
    targetDates,
    dirty,
    setTargetDate: (id: string, value: string) => {
      setTargetDates((current) => ({ ...current, [id]: value }));
      choose(id, "", value);
      setAcknowledged("");
    },
    choose,
    requiredIds,
    offset,
    setOffset,
    acknowledged,
    setAcknowledged,
    setOriginal: (value: string) => {
      if (value === String(original?.id) || save.isPending) return;
      const apply = () => {
        setSelected(value);
        setMappings([]);
        setRetired([]);
        setTargetDates({});
        setOffset(0);
        setAcknowledged("");
      };
      if (!dirty) return apply();
      confirm({
        title: coreT("records.discardTitle"),
        description: coreT("records.discardDescription"),
        confirmLabel: coreT("records.discardAction"),
        destructive: true,
        onConfirm: apply,
      });
    },
  };
}
