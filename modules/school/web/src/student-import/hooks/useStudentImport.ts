import type { ImportPreview, ProfileDescription } from "@bod/api-client/types.gen";
import type { ApiError, RecordScope } from "@bod/core";

import {
  recordQueries,
  useAuthStore,
  useConfirm,
  usePageSeries,
  useRecordCatalog,
  useRecordScope,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { importPageSize, studentImportApi } from "../api";
import { resolveClassNames } from "../class-names";
import { contractVersion } from "../profile";
import { useImportExpiry } from "./useImportExpiry";
import { useImportSource } from "./useImportSource";
import { useRevokePreview } from "./useRevokePreview";

const preservedParams = ["schoolYear"];

export function useStudentImport(
  onClose: () => void,
  registry = false,
  selection?: ProfileDescription,
) {
  const { t } = useTranslation("school");
  const confirm = useConfirm();
  const refresh = useWorkspaceRefresh();
  const queryClient = useQueryClient();
  const refreshed = useRef(false);
  const year = useRecordScope();
  const { getResource } = useRecordCatalog();
  const [session] = useState(() => useAuthStore.getState().sessionVersion);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function assertSession() {
    if (!mounted.current || session !== useAuthStore.getState().sessionVersion)
      throw new Error(t("import.sessionChanged"));
  }
  const profile = selection?.profile;
  const data = useImportSource(
    registry || profile ? "person" : "student",
    assertSession,
    registry,
    profile?.columns,
  );
  const { kind, text, file, delimiter, headers, mapping } = data;
  const [source, setSource] = useState(profile?.source ?? "school-csv");
  const [chosenClass, setClassId] = useState("");
  const [plan, setPlan] = useState<
    | (ImportPreview & {
        commandId: string;
        classCounts?: Map<string, number>;
        className?: string;
        year?: RecordScope["interval"] & { id: string };
      })
    | null
  >(null);
  const [finished, setFinished] = useState(false);

  const [acknowledged, setAcknowledged] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const classes = useQuery({
    ...recordQueries.all(getResource("classes")),
    enabled: kind === "student" || registry,
  });
  const yearId = String(year?.defaults.school_year_id ?? "");
  const availableClasses = useMemo(
    () => (classes.data ?? []).filter((row) => row.school_year_id === yearId),
    [classes.data, yearId],
  );
  const studentRecords = registry && kind === "person";
  const usesDefault =
    (studentRecords || kind === "student") && !mapping.class_name && !mapping.class_id;
  const selectedClass =
    usesDefault && chosenClass ? availableClasses.find((row) => row.id === chosenClass) : undefined;
  const classId = selectedClass ? chosenClass : "";
  const classUnavailable = usesDefault && !!chosenClass && !selectedClass;
  const review =
    year && (studentRecords || (kind === "student" && !mapping.class_id))
      ? {
          year: { ...year.interval, id: yearId },
          className: selectedClass ? String(selectedClass.name) : undefined,
        }
      : {};
  const yearChanged =
    !!plan?.year &&
    (plan.year.id !== yearId ||
      plan.year.start !== year?.interval.start ||
      plan.year.end !== year?.interval.end);
  const named = useMemo(
    () =>
      (mapping.class_name || registry) && classes.isSuccess && !plan && headers.length
        ? resolveClassNames(
            text,
            delimiter,
            mapping,
            availableClasses,
            year?.interval,
            registry && kind !== "student" ? kind : undefined,
            classId,
          )
        : null,
    [
      mapping,
      year,
      classes.isSuccess,
      plan,
      text,
      delimiter,
      availableClasses,
      registry,
      kind,
      classId,
      headers,
    ],
  );
  const invalidHeaders =
    !!profile &&
    (headers.length !== Object.keys(mapping).length ||
      Object.values(mapping).some((column) => !headers.includes(column)));
  const previewBlocked =
    file.isError ||
    !text.trim() ||
    !source.trim() ||
    !headers.length ||
    !Object.keys(mapping).length ||
    invalidHeaders ||
    classUnavailable ||
    ((!!mapping.class_name || registry) && !named?.rows);
  const preview = useMutation({
    retry: false,
    mutationFn: async () => {
      assertSession();
      if (previewBlocked) return;
      if (profile && selection) {
        if (profile.contract_version !== contractVersion) return;
        const result = await studentImportApi.previewProfile({
          content: text,
          approved_digest: selection.approval_digest,
          contract_version: profile.contract_version,
          revision: profile.revision,
          profile_id: profile.profile_id,
        });
        assertSession();
        setPlan({ ...result, commandId: crypto.randomUUID() });
        setAcknowledged(false);
        return;
      }
      if (mapping.class_name || registry) {
        if (!named?.rows) return;
        const result = await studentImportApi.previewRows({
          source: source.trim(),
          ...(registry
            ? {
                mode: "records",
                records: named.people,
                parent_links: named.grants,
              }
            : { rows: named.rows }),
        });
        assertSession();
        setPlan({
          ...result,
          ...review,
          commandId: crypto.randomUUID(),
          classCounts: mapping.class_name ? named.counts : undefined,
          ignored_source_columns: named.ignored,
        });
        setAcknowledged(false);
        return;
      }
      const defaults =
        classId && kind === "student" && !mapping.class_id
          ? {
              class_id: classId,
              ...(!mapping.valid_from ? { valid_from: year?.interval.start } : {}),
              ...(!mapping.valid_to ? { valid_to: year?.interval.end } : {}),
            }
          : {};
      const result = await studentImportApi.preview({
        source: source.trim(),
        content: text,
        record_type: kind,
        delimiter,
        columns: mapping,
        defaults,
      });
      assertSession();
      setPlan({ ...result, ...review, commandId: crypto.randomUUID() });
      setAcknowledged(false);
    },
  });
  async function readPlan(id: string, signal?: AbortSignal) {
    const latest = await studentImportApi.state(id, signal);
    if (latest.id !== id) throw new Error(t("import.changedReview"));
    return latest;
  }
  const state = useQuery({
    queryKey: [...workspaceKey, "school", "import", session, plan?.id],
    queryFn: ({ signal }) => readPlan(plan?.id ?? "", signal),
    enabled: !!plan && !finished,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const current = state.data ?? plan;
  const hasExpired = useImportExpiry(current ? [current] : []);
  const expired = !!current && hasExpired(current);
  const revoked = current?.status === "revoked";
  const revoke = useRevokePreview(
    state.isSuccess && !state.isFetching && !expired && !attempted ? state.data : null,
  );
  const completed = finished || current?.status === "completed";
  useEffect(() => {
    if (!completed || refreshed.current) return;
    refreshed.current = true;
    void Promise.allSettled([
      refresh(),
      queryClient.invalidateQueries({ queryKey: ["access", "users"] }),
    ]);
  }, [completed, refresh, queryClient]);
  const execute = useMutation({
    retry: false,
    mutationFn: async () => {
      assertSession();
      if (yearChanged && !attempted) throw new Error(t("import.yearChanged"));
      if (revoked) throw new Error(t("import.revokedHint"));
      if (!plan || expired || !acknowledged) throw new Error(t("import.expired"));
      setAttempted(true);
      // stejny command_id umoznuje bezpecne opakovat potvrzeni po ztrate odpovedi
      const latest = await readPlan(plan.id);
      assertSession();
      if (latest.status !== "completed") {
        if (
          latest.status !== "preview" ||
          !latest.can_confirm ||
          latest.revision !== plan.revision ||
          !(Date.parse(latest.expires_at) > Date.now())
        )
          throw new Error(t("import.changedReview"));
        const result = await studentImportApi.confirm(plan.id, {
          command_id: plan.commandId,
          expected_revision: plan.revision,
        });
        assertSession();
        if (result.plan_id !== plan.id || result.status !== "completed")
          throw new Error(t("import.changedReview"));
      }
      setFinished(true);
    },
    onError: (error) => {
      if (!mounted.current || session !== useAuthStore.getState().sessionVersion) return;
      const status = (error as ApiError).status;
      if (status && status >= 400 && status < 500) setAttempted(false);
      void state.refetch();
    },
  });
  const results = usePageSeries(
    (offset) => ({
      queryKey: [...workspaceKey, "school", "import-results", session, plan?.id, kind, offset],
      queryFn: ({ signal }) =>
        studentImportApi.results(
          plan?.id ?? "",
          registry && kind === "parent" ? "person" : kind,
          offset,
          signal,
        ),
      enabled: !!plan && completed,
      gcTime: 0,
    }),
    {
      size: importPageSize,
      count: (p) => p.entries.length,
      total: (p) => p.total_rows,
      merge: (pages) => ({ ...pages[0], entries: pages.flatMap((p) => p.entries) }),
    },
  );
  const running = useRef(false);
  function submit() {
    if (running.current || file.isPending || (!plan && previewBlocked)) return;
    running.current = true;
    const mutation = plan ? execute : preview;
    mutation.mutate(undefined, {
      onSettled: () => {
        running.current = false;
      },
    });
  }
  const pending = preview.isPending || execute.isPending || file.isPending;
  const dirty = !!text && !completed;
  useUnsavedChanges(dirty || pending, {
    preserveQuery: profile || plan || pending ? undefined : preservedParams,
  });
  function close() {
    if (pending) return;
    if (!dirty) return onClose();
    confirm({
      title: t("import.closeTitle"),
      description: t(
        attempted && !revoked
          ? "import.closeUncertain"
          : plan && !expired && !revoked
            ? "import.closePreview"
            : "import.closeDraft",
      ),
      confirmLabel: t("import.closeConfirm"),
      destructive: true,
      onConfirm: onClose,
    });
  }
  function edit() {
    if (pending || (attempted && !revoked)) return;
    setPlan(null);
    setAttempted(false);
    setAcknowledged(false);
    preview.reset();
    execute.reset();
  }
  return {
    ...data,
    submit,
    source,
    setSource,
    invalidHeaders,
    previewBlocked,
    yearChanged: yearChanged && !attempted,
    classUnavailable,
    named,
    classId,
    setClassId,
    classes,
    availableClasses,
    plan,
    current,
    completed,
    revoke,
    revoked,
    expired,
    pending,
    dirty,
    attempted,
    state,
    preview,
    execute,
    results,
    acknowledged,
    setAcknowledged,

    pageSize: importPageSize,
    close,
    edit,
  };
}
