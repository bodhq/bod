import type { RolloverPreview, RolloverResult } from "@bod/api-client/types.gen";

import {
  addDays,
  recordQueries,
  rowLabel,
  today,
  useAuthStore,
  useDiscardChanges,
  useRecordCatalog,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { rolloverApi, rolloverPageSize } from "./api";
import { type ClassDraft, classDraft, validTransitions } from "./model";

export function useYearRollover(onClose: () => void) {
  const { t } = useTranslation("school");
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const assertSession = () => {
    if (session !== useAuthStore.getState().sessionVersion)
      throw new Error(t("rollover.sessionChanged"));
  };
  const years = useQuery(recordQueries.all(getResource("school_years")));
  const classes = useQuery(recordQueries.all(getResource("classes")));
  const enrollments = useQuery(recordQueries.all(getResource("class_enrollments")));
  const accounts = useQuery(recordQueries.directory());
  const [sourceId, setSource] = useState("");
  const [targetId, setTarget] = useState("");
  const [step, setStep] = useState(0);
  const [drafts, setDrafts] = useState<ClassDraft[]>([]);
  const [destinations, setDestinations] = useState<Record<string, string | null>>({});
  const [copyGroups, setCopyGroups] = useState(true);
  const [copyTeaching, setCopyTeaching] = useState(false);
  const [preview, setPreview] = useState<(RolloverPreview & { commandId: string }) | null>(null);
  const [result, setResult] = useState<RolloverResult | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [offset, setOffset] = useState(0);
  const [changed, setChanged] = useState(false);
  const sortedYears = [...(years.data ?? [])].sort((a, b) =>
    String(b.starts_on).localeCompare(String(a.starts_on)),
  );
  const source =
    sortedYears.find((row) => row.id === sourceId) ??
    sortedYears.find((row) => String(row.starts_on) <= today() && today() < String(row.ends_on)) ??
    sortedYears[0];
  const targetYears = sortedYears.filter(
    (row) => source && String(row.starts_on) >= String(source.ends_on),
  );
  const target = targetYears.find((row) => row.id === targetId) ?? targetYears.at(-1);
  const sourceClasses = (classes.data ?? []).filter((row) => row.school_year_id === source?.id);
  const targetClasses = (classes.data ?? []).filter((row) => row.school_year_id === target?.id);
  const included = drafts.filter((row) => row.included);
  const includedIds = new Set(included.map((row) => row.source_class_id));
  const lastDay = source ? addDays(String(source.ends_on), -1) : "";
  const students = (enrollments.data ?? []).filter(
    (row) =>
      includedIds.has(String(row.class_id)) &&
      String(row.valid_from) <= lastDay &&
      lastDay < String(row.valid_to ?? "9999-12-31"),
  );
  const names = new Map((accounts.data ?? []).map((row) => [row.id, rowLabel(row)]));
  const pendingData =
    years.isPending || classes.isPending || enrollments.isPending || accounts.isPending;
  const dataError = years.error ?? classes.error ?? enrollments.error ?? accounts.error;
  const review = useQuery({
    queryKey: [...workspaceKey, "year-rollover", session, preview?.id, offset],
    queryFn: ({ signal }) => rolloverApi.state(preview?.id ?? "", offset, signal),
    enabled: !!preview && step === 2 && !result,
    staleTime: 0,
  });
  const makePreview = useMutation({
    retry: false,
    mutationFn: async () => {
      assertSession();
      if (!source || !target || !validTransitions(drafts, targetClasses))
        throw new Error(t("rollover.invalidClasses"));
      const validStudents = new Set(students.map((row) => String(row.student_id)));
      const targets = new Map(included.map((row) => [row.source_class_id, row.target_name.trim()]));
      const overrides = Object.entries(destinations).filter(([id]) => validStudents.has(id));
      if (overrides.some(([, name]) => name !== null && !targets.has(name)))
        throw new Error(t("rollover.invalidDestination"));
      const response = await rolloverApi.preview({
        source_school_year_id: String(source.id),
        target_school_year_id: String(target.id),
        classes: included.map(({ included: _included, ...row }) => ({
          ...row,
          target_name: row.target_name.trim(),
        })),
        student_destinations: overrides.map(([student_id, destinationId]) => ({
          student_id,
          target_class_name: destinationId === null ? null : (targets.get(destinationId) ?? ""),
        })),
        copy_groups: copyGroups,
        copy_teaching_assignments: copyTeaching,
      });
      assertSession();
      return response;
    },
    onSuccess: (response) => {
      setPreview({ ...response, commandId: crypto.randomUUID() });
      setAcknowledged(false);
      setOffset(0);
      setStep(2);
    },
  });
  const confirm = useMutation({
    retry: false,
    mutationFn: async () => {
      assertSession();
      if (!preview || !acknowledged) throw new Error(t("rollover.reviewRequired"));
      // stejny prikaz pri opakovani; stav resi ztracenou odpoved po uspesnem potvrzeni
      const state = await rolloverApi.state(preview.id);
      assertSession();
      if (state.status === "completed" && state.result) return state.result;
      if (
        state.status !== "preview" ||
        state.revision !== preview.revision ||
        Date.parse(state.expires_at) <= Date.now()
      )
        throw new Error(t("rollover.expired"));
      const response = await rolloverApi.confirm(preview.id, {
        command_id: preview.commandId,
        expected_revision: preview.revision,
      });
      assertSession();
      return response;
    },
    onSuccess: (response) => {
      setResult(response);
      setChanged(false);
      void refresh();
    },
  });
  useEffect(() => {
    const state = review.data;
    if (
      !result &&
      state?.id === preview?.id &&
      state?.status === "completed" &&
      state.result &&
      session === useAuthStore.getState().sessionVersion
    ) {
      setResult(state.result);
      setChanged(false);
      void refresh();
    }
  }, [review.data, preview?.id, result, session, refresh]);
  const pending = makePreview.isPending || confirm.isPending;
  const dirty = changed && !result;
  useUnsavedChanges(dirty);
  const close = useDiscardChanges(dirty, pending, onClose);
  const resetPreview = () => {
    setPreview(null);
    makePreview.reset();
    confirm.reset();
    setAcknowledged(false);
  };
  const error = makePreview.error ?? confirm.error;
  const reason = error && "reason" in error ? String(error.reason) : "";
  return {
    t,
    years,
    sortedYears,
    source,
    target,
    targetYears,
    sourceClasses,
    targetClasses,
    drafts,
    included,
    students,
    names,
    accounts,
    copyGroups,
    copyTeaching,
    destinations,
    step,
    preview,
    result,
    review,
    offset,
    pageSize: rolloverPageSize,
    setOffset,
    acknowledged,
    setAcknowledged,
    pending,
    pendingData,
    dataError,
    error,
    dirty,
    close,
    makePreview,
    confirm,
    valid: validTransitions(drafts, targetClasses),
    errorMessage:
      reason === "stale_rollover_preview"
        ? t("rollover.expired")
        : reason === "rollover_groups_incomplete"
          ? t("rollover.incompleteGroups")
          : undefined,
    reload: () => {
      void years.refetch();
      void classes.refetch();
      void enrollments.refetch();
      void accounts.refetch();
    },
    chooseSource: (id: string) => {
      setSource(id);
      setTarget("");
      setDrafts([]);
      setDestinations({});
      setChanged(true);
      resetPreview();
    },
    chooseTarget: (id: string) => {
      setTarget(id);
      setChanged(true);
      resetPreview();
    },
    next: () => {
      if (!drafts.length) setDrafts(sourceClasses.map(classDraft));
      setChanged(true);
      setStep(1);
    },
    back: () => {
      resetPreview();
      setStep(step === 2 ? 1 : 0);
    },
    update: (id: string, patch: Partial<ClassDraft>) => {
      setDrafts((rows) =>
        rows.map((row) => (row.source_class_id === id ? { ...row, ...patch } : row)),
      );
      setChanged(true);
      makePreview.reset();
    },
    setDestination: (id: string, name: string | null | undefined) => {
      setDestinations((rows) => {
        const next = { ...rows };
        if (name === undefined) delete next[id];
        else next[id] = name;
        return next;
      });
      setChanged(true);
      makePreview.reset();
    },
    setCopyGroups: (value: boolean) => {
      setCopyGroups(value);
      if (!value) setCopyTeaching(false);
      setChanged(true);
      makePreview.reset();
    },
    setCopyTeaching: (value: boolean) => {
      setCopyTeaching(value);
      if (value) setCopyGroups(true);
      setChanged(true);
      makePreview.reset();
    },
  };
}

export type YearRolloverModel = ReturnType<typeof useYearRollover>;
