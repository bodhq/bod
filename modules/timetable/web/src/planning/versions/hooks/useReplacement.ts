import type {
  OccurrenceMapping,
  ReplacedLesson,
  ReplacementPreview,
  TimetableVersionsRead,
  VersionOverview,
} from "@bod/api-client";

import {
  replacementPreviewApiV1TimetableTimetableVersionsVersionIdReplacementPreviewGet,
  replacementPreviewWithMappingsApiV1TimetableTimetableVersionsVersionIdReplacementPreviewPost,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  request,
  useConfirm,
  useRecordOptions,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { lessonKey, transferOutcomes } from "../transfers";

export function useReplacement(overview: VersionOverview, onClose: () => void) {
  const { t } = useTranslation("timetable");
  const { t: coreT } = useTranslation();
  const confirm = useConfirm();
  const plans = useRecordOptions("teaching_plans");
  const versions = useRecordOptions("timetable_versions");
  const [selected, setSelected] = useState("");
  const [mappings, setMappings] = useState<OccurrenceMapping[]>([]);
  const [retired, setRetired] = useState<string[]>([]);
  const [offset, setOffset] = useState(0);
  const [acknowledged, setAcknowledged] = useState("");
  const dirty = mappings.length > 0 || retired.length > 0;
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
  const originalId = String(original?.id ?? "");
  const body = useMemo(
    () => ({
      original_version_id: originalId,
      mappings,
      retire_occurrence_ids: retired,
    }),
    [originalId, mappings, retired],
  );
  const save = useMutation({
    retry: false,
    mutationFn: async (result: ReplacementPreview) => {
      if (
        !result.can_confirm ||
        transferOutcomes(result, body)?.incomplete ||
        acknowledged !== result.preview_revision
      )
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
  const preview = useQuery({
    queryKey: [...workspaceKey, "replacement-preview", overview.version.id, body],
    queryFn: async ({ signal }) => {
      const options = { client: apiClient, path: { version_id: overview.version.id }, signal };
      if (!mappings.length && !retired.length)
        return apiData(
          await replacementPreviewApiV1TimetableTimetableVersionsVersionIdReplacementPreviewGet({
            ...options,
            query: { original_version_id: body.original_version_id },
          }),
        );
      return apiData(
        await replacementPreviewWithMappingsApiV1TimetableTimetableVersionsVersionIdReplacementPreviewPost(
          {
            ...options,
            body,
          },
        ),
      );
    },
    select: (data) => {
      if (
        data.original.id !== originalId ||
        data.replacement.id !== overview.version.id ||
        !data.preview_revision ||
        !data.revision ||
        (data.can_confirm &&
          (data.publication_issues.length > 0 || data.confirmation_reasons.length > 0))
      )
        throw new Error(t("replacement.incomplete"));
      return data;
    },
    // po zverejneni uz by opakovani nahledu nad puvodni verzi nebylo platne
    enabled: !!original && !save.isPending && !save.isSuccess,
    gcTime: 0,
    placeholderData: (last) =>
      last?.original.id === original?.id && last?.replacement.id === overview.version.id
        ? last
        : undefined,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const outcomes = useMemo(
    () => (preview.data ? transferOutcomes(preview.data, body) : null),
    [preview.data, body],
  );
  const choose = (id: string, value: ReplacedLesson | "retire" | undefined) => {
    setAcknowledged("");
    setMappings((current) => [
      ...current.filter((item) => item.lesson_occurrence_id !== id),
      ...(value && value !== "retire"
        ? [
            {
              lesson_occurrence_id: id,
              timetable_entry_id: value.timetable_entry_id,
              scheduled_date: value.scheduled_date,
            },
          ]
        : []),
    ]);
    setRetired((current) => [
      ...current.filter((item) => item !== id),
      ...(value === "retire" ? [id] : []),
    ]);
  };
  const { page, total } = useMemo(() => {
    const data = preview.data;
    if (!data) return { page: [], total: 0 };
    const pending = new Set(data.mapping_candidates.map((item) => item.lesson_occurrence_id));
    const archived = new Set(retired);
    const selected = new Map(mappings.map((item) => [item.lesson_occurrence_id, item]));
    const reserved = new Map(mappings.map((item) => [lessonKey(item), item.lesson_occurrence_id]));
    const transfers = new Map(
      data.occurrence_transfers.map((item) => [item.lesson_occurrence_id, item]),
    );
    // poradi puvodnich hodin zustava stejne i po volbe zachovat v historii
    const lessons = data.replaced_lessons.flatMap((before) => {
      const id = before.lesson_occurrence_id;
      if (!id || !(pending.has(id) || selected.has(id) || archived.has(id))) return [];
      return [{ id, before }];
    });
    const page = lessons.slice(0, offset + 10).map(({ id, before }) => {
      const date = Date.parse(before.scheduled_date);
      const distance = (item: ReplacedLesson) => Math.abs(Date.parse(item.scheduled_date) - date);
      const options = data.replacement_lessons
        .filter((item) => {
          if (
            item.lesson_occurrence_id ||
            item.subject_id !== before.subject_id ||
            item.group_id !== before.group_id
          )
            return false;
          const owner = reserved.get(lessonKey(item));
          return !owner || owner === id;
        })
        .sort((a, b) => distance(a) - distance(b) || a.starts_at.localeCompare(b.starts_at));
      const assigned = selected.get(id);
      const automatic = transfers.get(id);
      return {
        id,
        before,
        options,
        automatic: automatic && options.find((item) => lessonKey(item) === lessonKey(automatic)),
        value: archived.has(id) ? "retire" : assigned ? lessonKey(assigned) : "",
      };
    });
    return { page, total: lessons.length };
  }, [preview.data, mappings, retired, offset]);
  return {
    outcomes,
    plans,
    versions,
    choices,
    original,
    preview,
    save,
    submit: () => {
      if (
        original &&
        preview.isSuccess &&
        preview.fetchStatus === "idle" &&
        !preview.isPlaceholderData &&
        !save.isPending &&
        !save.isSuccess
      )
        save.mutate(preview.data);
    },
    dirty,
    choose,
    page,
    total,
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
