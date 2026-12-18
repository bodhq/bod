import type { ImportPreview } from "@bod/api-client/types.gen";
import type { ApiError } from "@bod/core";

import {
  recordQueries,
  useAuthStore,
  useConfirm,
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
import { csvHeaders, type Delimiter, type ImportKind, importFields } from "../model";

export function useStudentImport(onClose: () => void, registry = false) {
  const { t } = useTranslation("school");
  const confirm = useConfirm();
  const refresh = useWorkspaceRefresh();
  const queryClient = useQueryClient();
  const refreshed = useRef(false);
  const scope = useRecordScope();
  const [year] = useState(() => scope);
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
  const [kind, setKind] = useState<ImportKind>(registry ? "person" : "student");
  const [source, setSource] = useState("school-csv");
  const [text, setText] = useState("");
  const [delimiter, setDelimiter] = useState<Delimiter>("semicolon");
  const [columns, setColumns] = useState<Record<string, string>>({});
  const [classId, setClassId] = useState("");
  const [plan, setPlan] = useState<
    (ImportPreview & { commandId: string; classCounts?: Map<string, number> }) | null
  >(null);
  const [finished, setFinished] = useState(false);
  const [offset, setOffset] = useState(0);
  const [acknowledged, setAcknowledged] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [attempted, setAttempted] = useState(false);
  useEffect(() => {
    if (!plan) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(0, Date.parse(plan.expires_at) - Date.now() + 10),
    );
    return () => clearTimeout(timer);
  }, [plan]);
  const headers = useMemo(() => csvHeaders(text, delimiter), [text, delimiter]);
  const mapping = useMemo<Record<string, string>>(
    () =>
      Object.fromEntries(
        importFields[kind].flatMap((field) => {
          const column = columns[field] ?? (headers.includes(field) ? field : "");
          return column && headers.includes(column) ? [[field, column]] : [];
        }),
      ),
    [columns, headers, kind],
  );
  const classes = useQuery({
    ...recordQueries.all(getResource("classes")),
    enabled: kind === "student" || registry,
  });
  const yearId = String(year?.defaults.school_year_id ?? "");
  const availableClasses = useMemo(
    () => (classes.data ?? []).filter((row) => row.school_year_id === yearId),
    [classes.data, yearId],
  );
  const named = useMemo(
    () =>
      (mapping.class_name || registry) && classes.isSuccess && !plan && headers.length
        ? resolveClassNames(
            text,
            delimiter,
            mapping,
            availableClasses,
            year?.interval,
            registry,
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
      classId,
      headers,
    ],
  );
  const namesBlocked = (!!mapping.class_name || registry) && !named?.rows;
  const preview = useMutation({
    retry: false,
    mutationFn: async () => {
      assertSession();
      if (mapping.class_name || registry) {
        if (!named?.rows) return;
        const result = await studentImportApi.previewRows({
          source: source.trim(),
          ...(registry
            ? {
                mode: "records",
                records: named.rows.map(
                  ({ external_id, first_name, last_name, class_id, valid_from, valid_to }) => ({
                    external_id,
                    first_name: first_name ?? "",
                    last_name: last_name ?? "",
                    role: "student",
                    class_id,
                    valid_from,
                    valid_to,
                  }),
                ),
              }
            : { rows: named.rows }),
        });
        assertSession();
        setPlan({
          ...result,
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
      setPlan({ ...result, commandId: crypto.randomUUID() });
      setAcknowledged(false);
    },
  });
  const state = useQuery({
    queryKey: [...workspaceKey, "school", "import", session, plan?.id],
    queryFn: ({ signal }) => studentImportApi.state(plan?.id ?? "", signal),
    enabled: !!plan && !finished,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const current = state.data ?? plan;
  const expired = !!plan && Date.parse(plan.expires_at) <= now;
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
      if (!plan || expired || !acknowledged) throw new Error(t("import.expired"));
      setAttempted(true);
      // stejny command_id umoznuje bezpecne opakovat potvrzeni po ztrate odpovedi
      const latest = await studentImportApi.state(plan.id);
      assertSession();
      if (latest.status !== "completed") {
        if (
          !latest.can_confirm ||
          latest.revision !== plan.revision ||
          Date.parse(latest.expires_at) <= Date.now()
        )
          throw new Error(t("import.changedReview"));
        await studentImportApi.confirm(plan.id, {
          command_id: plan.commandId,
          expected_revision: plan.revision,
        });
        assertSession();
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
  const results = useQuery({
    queryKey: [...workspaceKey, "school", "import-results", session, plan?.id, kind, offset],
    queryFn: ({ signal }) => studentImportApi.results(plan?.id ?? "", kind, offset, signal),
    enabled: !!plan && completed,
    gcTime: 0,
  });
  const file = useMutation({
    retry: false,
    mutationFn: async (file: File) => {
      assertSession();
      if (file.size > 4 * 1024 * 1024) throw new Error(t("import.fileError"));
      let content: string;
      try {
        content = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      } catch {
        throw new Error(t("import.fileError"));
      }
      assertSession();
      setText(content);
      setColumns({});
      if (file.name.toLowerCase().endsWith(".tsv")) setDelimiter("tab");
    },
  });
  const running = useRef(false);
  function submit() {
    if (running.current || file.isPending) return;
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
  useUnsavedChanges(dirty || pending);
  function close() {
    if (pending) return;
    if (!dirty) return onClose();
    confirm({
      title: t("import.closeTitle"),
      description: t(attempted ? "import.closeUncertain" : "import.closeDraft"),
      confirmLabel: t("import.closeConfirm"),
      destructive: true,
      onConfirm: onClose,
    });
  }
  function edit() {
    if (attempted) return;
    setPlan(null);
    setAcknowledged(false);
    preview.reset();
    execute.reset();
  }
  return {
    year,
    file,
    submit,
    kind,
    setKind,
    source,
    setSource,
    text,
    setText,
    delimiter,
    setDelimiter,
    columns,
    setColumns,
    headers,
    mapping,
    namesBlocked,
    named,
    classId,
    setClassId,
    classes,
    availableClasses,
    plan,
    current,
    completed,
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
    offset,
    setOffset,
    pageSize: importPageSize,
    close,
    edit,
  };
}
