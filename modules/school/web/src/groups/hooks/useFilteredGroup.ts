import type {
  GroupCandidateFilters,
  GroupPreview,
  RevisionCommand,
} from "@bod/api-client/types.gen";

import {
  isSchoolDate,
  useAuthStore,
  usePageSeries,
  useRecordScope,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { GROUP_PREVIEW_PAGE_SIZE, groupApi } from "../api";

export function useFilteredGroup(onCreated: (id: string) => void, initialClassId?: string) {
  const { t } = useTranslation("school");
  const scope = useRecordScope();
  const refresh = useWorkspaceRefresh();
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const defaults = {
    name: "",
    from: scope?.interval.start ?? "",
    to: scope?.interval.end ?? "",
    classIds: initialClassId ? [initialClassId] : [],
    gender: "" as NonNullable<GroupCandidateFilters["gender"]> | "",
    studyField: "",
    specialization: "",
    search: "",
  };
  const [values, setValues] = useState(defaults);
  const [preview, setPreview] = useState<{
    data: GroupPreview;
    command: RevisionCommand;
  } | null>(null);

  const valid =
    !!scope &&
    !!values.name.trim() &&
    isSchoolDate(values.from) &&
    isSchoolDate(values.to || scope.interval.end) &&
    values.from >= scope.interval.start &&
    values.from < (values.to || scope.interval.end) &&
    (values.to || scope.interval.end) <= scope.interval.end;
  const checkSession = () => {
    if (session !== useAuthStore.getState().sessionVersion)
      throw new Error(t("filtered.sessionChanged"));
  };
  const page = usePageSeries(
    (offset) => ({
      queryKey: [...workspaceKey, "group-filter-preview", session, preview?.data.id, offset],
      queryFn: async ({ signal }) => {
        checkSession();
        if (!offset && preview) return preview.data;
        const result = await groupApi.page(preview?.data.id ?? "", offset, signal);
        checkSession();
        return result;
      },
      enabled: !!preview,
      initialData: offset === 0 ? preview?.data : undefined,
      staleTime: Infinity,
      retry: false,
    }),
    {
      size: GROUP_PREVIEW_PAGE_SIZE,
      revision: (page) => page.revision,
      count: (p) => p.candidates.length,
      total: (p) => p.total,
      merge: (pages) => ({ ...pages[0], candidates: pages.flatMap((p) => p.candidates) }),
    },
  );
  const prepare = useMutation({
    mutationFn: async () => {
      checkSession();
      if (!valid || !scope) throw new Error(t("filtered.invalid"));
      const result = await groupApi.preview({
        group: {
          name: values.name.trim(),
          school_year_id: String(scope.defaults.school_year_id),
          membership_mode: "explicit",
        },
        filters: {
          on_date: values.from,
          class_ids: values.classIds,
          gender: values.gender || null,
          study_field_id: values.studyField || null,
          specialization_id: values.specialization || null,
          q: values.search.trim(),
        },
        valid_to: values.to || scope.interval.end,
      });
      checkSession();
      return result;
    },
    onSuccess: (data) => {
      save.reset();

      setPreview({
        data,
        command: { command_id: crypto.randomUUID(), expected_revision: data.revision },
      });
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      checkSession();
      if (!preview) throw new Error(t("filtered.invalid"));
      // opakovani po ztrate odpovedi pouziva stejny prikaz i revizi
      const result = await groupApi.confirm(preview.data.id, preview.command);
      checkSession();
      return result;
    },
    onSuccess: (result) => {
      void refresh();
      setValues(defaults);
      setPreview(null);

      prepare.reset();
      onCreated(result.group.id);
    },
  });
  const error = save.error ?? prepare.error;
  const reason = error && "reason" in error ? String(error.reason) : "";
  const stale = reason === "stale_preview";
  const uncertain =
    save.isError &&
    !("status" in save.error && [400, 401, 403, 404, 422].includes(Number(save.error.status))) &&
    !stale;
  const back = () => {
    if (uncertain) return;
    setPreview(null);

    prepare.reset();
    save.reset();
  };
  const reset = () => {
    back();
    if (!uncertain) setValues(defaults);
  };
  return {
    values,
    setValues,
    scope,
    valid,
    preview: preview?.data,
    rows: page.data?.candidates,

    page,
    pageSize: GROUP_PREVIEW_PAGE_SIZE,
    prepare,
    save,
    pending: prepare.isPending || save.isPending,
    dirty: JSON.stringify(values) !== JSON.stringify(defaults) || !!preview,
    error,
    errorDetail: stale || reason === "data_policy_missing" ? undefined : error,
    errorTitle: t(
      stale
        ? "filtered.stale"
        : reason === "data_policy_missing"
          ? "filtered.policy"
          : "filtered.failed",
    ),
    stale,
    uncertain,
    back,
    reset,
  };
}
