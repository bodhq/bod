import type { RolloverPreview, RolloverResult } from "@bod/api-client/types.gen";
import type { ApiError } from "@bod/core";

import {
  addDays,
  recordQueries,
  rowLabel,
  today,
  useAuthStore,
  useDiscardChanges,
  usePageSeries,
  useRecordCatalog,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { rolloverApi, rolloverPageSize } from "../api";
import {
  additionalTargetName,
  type ClassDraft,
  classDraft,
  sameSelection,
  validTransitions,
  workloadChoices,
} from "../model";
import {
  canResumeAttempt,
  currentPreview,
  type RolloverReference,
  readRolloverReference,
  restoreRolloverDraft,
  writeRolloverReference,
} from "../recovery";

export function useYearRollover(onClose: () => void) {
  const { t } = useTranslation("school");
  const { getResource, resources } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const owner = useAuthStore.getState().user;
  const storageKey = useRef(
    `bod.school.rollover:${owner?.id}:${owner?.active_role}:${owner?.active_context ?? ""}`,
  ).current;
  const [savedReference, setSavedReference] = useState(() => readRolloverReference(storageKey));
  const [recoveryDismissed, setRecoveryDismissed] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const persist = (value: RolloverReference | null) => {
    setStorageFailed(!writeRolloverReference(storageKey, value));
    setSavedReference(value);
  };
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
  const [assignmentSelection, setAssignmentSelection] = useState<string[] | null>(null);
  const [sourceVersionIds, setSourceVersionIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<
    | (RolloverPreview & {
        commandId: string;
        assignmentSelection: string[] | null;
        sourceVersionIds: string[];
      })
    | null
  >(null);
  const [result, setResult] = useState<RolloverResult | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);

  const [changed, setChanged] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [confirmationAttempted, setConfirmationAttempted] = useState(false);
  const showRecovery = !!savedReference && !recoveryDismissed && !preview && !result;
  const savedState = useQuery({
    queryKey: [
      ...workspaceKey,
      "year-rollover-recovery",
      storageKey,
      session,
      savedReference?.planId,
    ],
    queryFn: ({ signal }) => rolloverApi.state(savedReference?.planId ?? "", 0, signal),
    enabled: showRecovery,
    retry: false,
    staleTime: 0,
  });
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
  const included = drafts.filter((row) => row.outcome === "transfer");
  const graduating = drafts.filter((row) => row.outcome === "graduate");
  const skipped = drafts.filter((row) => row.outcome === "skip");
  const includedIds = new Set(included.map((row) => row.source_class_id));
  const targetKeys = new Set(included.map((row) => row.key));
  const graduatingIds = new Set(graduating.map((row) => row.source_class_id));
  const lastDay = source ? addDays(String(source.ends_on), -1) : "";
  const students = (enrollments.data ?? []).filter(
    (row) =>
      (includedIds.has(String(row.class_id)) || graduatingIds.has(String(row.class_id))) &&
      String(row.valid_from) <= lastDay &&
      lastDay < String(row.valid_to ?? "9999-12-31"),
  );
  const validDestinations = students.every((row) => {
    const destination = destinations[String(row.student_id)];
    return (
      destination == null ||
      (targetKeys.has(destination) && !graduatingIds.has(String(row.class_id)))
    );
  });
  const names = new Map((accounts.data ?? []).map((row) => [row.id, rowLabel(row)]));
  const usernames = new Map((accounts.data ?? []).map((row) => [row.id, row.username]));
  const pendingData =
    years.isPending || classes.isPending || enrollments.isPending || accounts.isPending;
  const dataError = years.error ?? classes.error ?? enrollments.error ?? accounts.error;
  const review = usePageSeries(
    (offset) => ({
      queryKey: [...workspaceKey, "year-rollover", session, preview?.id, offset],
      queryFn: ({ signal }) => rolloverApi.state(preview?.id ?? "", offset, signal),
      enabled: !!preview && step === 2 && !result,
      staleTime: 0,
      refetchInterval: 30_000,
    }),
    {
      size: rolloverPageSize,
      revision: (page) => page.revision,
      count: (p) => p.students.length,
      total: (p) => p.total_students,
      merge: (pages) => ({ ...pages[0], students: pages.flatMap((p) => p.students) }),
    },
  );
  const expiresAt = preview ? Date.parse(review.data?.expires_at ?? preview.expires_at) : NaN;
  useEffect(() => {
    if (!Number.isFinite(expiresAt)) return;
    setNow(Date.now());
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [expiresAt]);
  const reviewStale =
    !!preview &&
    (!(expiresAt > now) ||
      (!!review.data && !currentPreview(review.data, preview.id, preview.revision, now)));
  const blockingIssues = review.data?.blocking_issues ?? preview?.blocking_issues ?? [];
  const workloads = workloadChoices(preview);
  const contextResources = ["teaching_plans", "teaching_assignments", "timetable_versions"].flatMap(
    (id) => resources.filter((resource) => resource.id === id),
  );
  const needsContext =
    copyTeaching &&
    ((preview?.teaching_plan_count ?? 0) > 0 || (!preview && sourceVersionIds.length > 0));
  const workloadContext = useQueries({
    queries: contextResources.map((resource) => ({
      ...recordQueries.all(resource),
      enabled: needsContext,
    })),
  });
  const contextRows = (id: string) =>
    workloadContext[contextResources.findIndex((resource) => resource.id === id)]?.data ?? [];
  const sourcePlans = contextRows("teaching_plans").filter(
    (row) => row.school_year_id === source?.id,
  );
  const plansById = new Map(sourcePlans.map((row) => [String(row.id), rowLabel(row)]));
  const assignmentPlans = new Map(
    contextRows("teaching_assignments").map((row) => [
      String(row.id),
      String(row.teaching_plan_id),
    ]),
  );
  const sourceVersions = contextRows("timetable_versions").filter((row) =>
    plansById.has(String(row.teaching_plan_id)),
  );
  const versionsById = new Map(sourceVersions.map((row) => [String(row.id), row]));
  const validVersions =
    sourceVersionIds.every((id) => versionsById.has(id)) &&
    new Set(sourceVersionIds.map((id) => versionsById.get(id)?.teaching_plan_id)).size ===
      sourceVersionIds.length;
  const workloadContextPending =
    needsContext && workloadContext.some((query) => query.isPending || query.isFetching);
  const workloadContextError = needsContext
    ? (workloadContext.find((query) => query.error)?.error ??
      (!workloadContextPending &&
      (contextResources.length !== 3 ||
        workloads.some((row) => !plansById.has(assignmentPlans.get(row.id) ?? "")))
        ? new Error(t("rollover.workloadContextUnavailable"))
        : null))
    : null;
  const selectedAssignments = new Set(assignmentSelection ?? preview?.copied_assignment_ids ?? []);
  const selectionChanged =
    !!preview &&
    !sameSelection(
      [...selectedAssignments],
      preview.assignmentSelection ?? preview.copied_assignment_ids ?? [],
    );
  const versionsChanged = !!preview && !sameSelection(sourceVersionIds, preview.sourceVersionIds);
  const needsPreview = selectionChanged || versionsChanged || reviewStale;
  const canConfirm =
    !!preview &&
    !!review.data?.can_confirm &&
    !reviewStale &&
    !selectionChanged &&
    !versionsChanged &&
    validVersions &&
    !workloadContextPending &&
    !workloadContextError &&
    !blockingIssues.length &&
    !review.isFetching &&
    !review.error &&
    !review.continuation.failed &&
    !review.continuation.pending;
  const makePreview = useMutation({
    retry: false,
    mutationFn: async () => {
      assertSession();
      if (!source || !target || !validTransitions(drafts, targetClasses))
        throw new Error(t("rollover.invalidClasses"));
      const validStudents = new Set(students.map((row) => String(row.student_id)));
      const targets = new Map(included.map((row) => [row.key, row.target_name.trim()]));
      const overrides = Object.entries(destinations).filter(([id]) => validStudents.has(id));
      if (!validDestinations) throw new Error(t("rollover.invalidDestination"));
      if (!validVersions) throw new Error(t("rollover.invalidVersions"));
      const response = await rolloverApi.preview({
        source_school_year_id: String(source.id),
        target_school_year_id: String(target.id),
        classes: included.map(({ outcome: _outcome, key: _key, ...row }) => ({
          ...row,
          target_name: row.target_name.trim(),
        })),
        graduate_class_ids: graduating.map((row) => row.source_class_id),
        skip_class_ids: skipped.map((row) => row.source_class_id),
        student_destinations: overrides.map(([student_id, destinationId]) => ({
          student_id,
          target_class_name: destinationId === null ? null : (targets.get(destinationId) ?? ""),
        })),
        copy_groups: copyGroups,
        copy_teaching_assignments: copyTeaching,
        teaching_assignment_ids: copyTeaching ? assignmentSelection : undefined,
        source_timetable_version_ids: copyTeaching ? sourceVersionIds : [],
      });
      assertSession();
      return {
        ...response,
        assignmentSelection: copyTeaching ? assignmentSelection : null,
        sourceVersionIds: copyTeaching ? sourceVersionIds : [],
      };
    },
    onSuccess: (response) => {
      setConfirmationAttempted(false);
      const commandId = crypto.randomUUID();
      setPreview({ ...response, commandId });
      persist({ planId: response.id, revision: response.revision, commandId, attempted: false });
      setRecoveryDismissed(true);
      setAcknowledged(false);

      setStep(2);
    },
  });
  const confirm = useMutation({
    retry: false,
    mutationFn: async () => {
      assertSession();
      if (!preview || !acknowledged || selectionChanged || versionsChanged)
        throw new Error(t("rollover.reviewRequired"));
      // stejny prikaz pri opakovani; stav resi ztracenou odpoved po uspesnem potvrzeni
      const state = await rolloverApi.state(preview.id);
      assertSession();
      if (state.status === "completed" && state.result) return state.result;
      if (!currentPreview(state, preview.id, preview.revision, Date.now()))
        throw new Error(t("rollover.expired"));
      if (!state.can_confirm || state.blocking_issues?.length)
        throw new Error(t("rollover.blocked"));
      setConfirmationAttempted(true);
      persist({
        planId: preview.id,
        revision: preview.revision,
        commandId: preview.commandId,
        attempted: true,
      });
      const response = await rolloverApi.confirm(preview.id, {
        command_id: preview.commandId,
        expected_revision: preview.revision,
      });
      assertSession();
      return response;
    },
    onSuccess: (response) => {
      setConfirmationAttempted(false);
      setResult(response);
      setChanged(false);
      void refresh();
    },
    onError: (error: ApiError) => {
      if (error.status && error.status < 500) {
        setConfirmationAttempted(false);
        if (preview)
          persist({
            planId: preview.id,
            revision: preview.revision,
            commandId: preview.commandId,
            attempted: false,
          });
      }
    },
  });
  const recover = useMutation({
    retry: false,
    mutationFn: async () => {
      assertSession();
      const response = await review.refetch();
      assertSession();
      if (response.error) throw response.error;
      if (!response.data) throw new Error(t("rollover.reviewRequired"));
      return response.data;
    },
    onSuccess: () => {
      setConfirmationAttempted(false);
      setAcknowledged(false);
      confirm.reset();
    },
  });
  const resumeSaved = useMutation({
    retry: false,
    mutationFn: async () => {
      assertSession();
      if (!savedReference) throw new Error(t("rollover.reviewRequired"));
      const state = await rolloverApi.state(savedReference.planId);
      assertSession();
      if (state.status === "completed" && state.result) return { state, result: state.result };
      if (
        !years.data?.some((row) => row.id === state.request.source_school_year_id) ||
        !years.data?.some((row) => row.id === state.request.target_school_year_id)
      )
        throw new Error(t("rollover.savedYearUnavailable"));
      if (savedReference.attempted) {
        if (
          !canResumeAttempt(state, savedReference) ||
          state.revision !== savedState.data?.revision
        )
          throw new Error(t("rollover.savedAttemptUnavailable"));
        const result = await rolloverApi.confirm(savedReference.planId, {
          command_id: savedReference.commandId,
          expected_revision: state.revision,
        });
        assertSession();
        return { state, result };
      }
      return { state, result: null };
    },
    onSuccess: ({ state, result: restoredResult }) => {
      setSource(state.request.source_school_year_id);
      setTarget(state.request.target_school_year_id);
      setCopyGroups(state.request.copy_groups ?? true);
      setCopyTeaching(state.request.copy_teaching_assignments ?? false);
      if (restoredResult) {
        setResult(restoredResult);
        setChanged(false);
        void refresh();
        return;
      }
      const draft = restoreRolloverDraft(state.request, classes.data ?? []);
      setDrafts(draft.drafts);
      setDestinations(draft.destinations);
      setAssignmentSelection(state.request.teaching_assignment_ids ?? null);
      setSourceVersionIds(state.request.source_timetable_version_ids ?? []);
      setAcknowledged(false);
      setRecoveryDismissed(true);
      setChanged(true);
      setStep(1);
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
      setConfirmationAttempted(false);
      setResult(state.result);
      setChanged(false);
      void refresh();
    }
  }, [review.data, preview?.id, result, session, refresh]);
  const pending =
    makePreview.isPending || confirm.isPending || recover.isPending || resumeSaved.isPending;
  const confirmationUncertain = confirmationAttempted && !!confirm.error;
  const dirty = changed && !result;
  useUnsavedChanges(dirty && !confirmationUncertain);
  const close = useDiscardChanges(dirty && !confirmationUncertain, pending, () => {
    if (result) persist(null);
    onClose();
  });
  const resetPreview = () => {
    setPreview(null);
    makePreview.reset();
    confirm.reset();
    setAcknowledged(false);
  };
  const error = (makePreview.error ?? recover.error ?? confirm.error) as ApiError | null;
  const reason = error?.reason;
  const affectedAssignments = new Set(
    reason === "rollover_block_incomplete" && Array.isArray(error?.context?.assignment_ids)
      ? error.context.assignment_ids.filter((id): id is string => typeof id === "string")
      : [],
  );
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
    graduating,
    graduatingIds,
    skipped,
    students,
    names,
    usernames,
    accounts,
    copyGroups,
    copyTeaching,
    destinations,
    step,
    preview,
    result,
    review,
    reviewStale,
    blockingIssues,
    canConfirm,
    workloads,
    sourcePlans,
    sourceVersions,
    sourceVersionIds,
    versionsById,
    versionsChanged,
    validVersions,
    preferenceResource: resources.find((resource) => resource.id === "timetable_preferences"),
    plansById,
    assignmentPlans,
    workloadContextPending,
    workloadContextError,
    reloadWorkloadContext: () => {
      for (const query of workloadContext) void query.refetch();
    },
    selectedAssignments,
    selectionChanged,
    needsPreview,
    affectedAssignments,
    handledError:
      step === 2 && reason === "rollover_block_incomplete" && affectedAssignments.size > 0,
    pageSize: rolloverPageSize,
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
    recover,
    confirmationUncertain,
    showRecovery,
    savedState,
    savedReference,
    resumeSaved,
    storageFailed,
    forgetSaved: () => {
      persist(null);
      setRecoveryDismissed(true);
    },
    valid: validTransitions(drafts, targetClasses),
    validDestinations,
    errorMessage: confirmationUncertain
      ? t("rollover.confirmationUncertain")
      : reason === "stale_rollover_preview"
        ? t("rollover.expired")
        : reason === "rollover_blocking_issues"
          ? t("rollover.blocked")
          : reason === "rollover_groups_incomplete"
            ? t("rollover.incompleteGroups")
            : reason === "rollover_block_incomplete"
              ? t("rollover.incompleteBlock")
              : reason === "rollover_preference_scope_missing"
                ? t("rollover.preferenceScopeMissing")
                : reason === "rollover_preference_parameters_invalid"
                  ? t("rollover.preferenceInvalid")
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
      setAssignmentSelection(null);
      setSourceVersionIds([]);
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
        rows
          .filter(
            (row) =>
              !(
                row.source_class_id === id &&
                !row.default_for_source &&
                patch.outcome &&
                patch.outcome !== "transfer"
              ),
          )
          .map((row) => (row.key === id ? { ...row, ...patch } : row)),
      );
      setChanged(true);
      makePreview.reset();
    },
    addTarget: (key: string) => {
      const newKey = crypto.randomUUID();
      setDrafts((rows) => {
        const original = rows.find((row) => row.key === key);
        if (!original) return rows;
        const names = new Set([
          ...rows.map((row) => row.target_name.trim()),
          ...targetClasses.map((row) => String(row.name)),
        ]);
        const name = additionalTargetName(original.target_name, names);
        return [
          ...rows,
          { ...original, key: newKey, target_name: name, default_for_source: false },
        ];
      });
      setChanged(true);
      makePreview.reset();
      return newKey;
    },
    removeTarget: (key: string) => {
      setDrafts((rows) => rows.filter((row) => row.key !== key || row.default_for_source));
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
      if (!value) {
        setCopyTeaching(false);
        setAssignmentSelection(null);
        setSourceVersionIds([]);
      }
      setChanged(true);
      makePreview.reset();
    },
    setCopyTeaching: (value: boolean) => {
      setCopyTeaching(value);
      if (value) setCopyGroups(true);
      else {
        setAssignmentSelection(null);
        setSourceVersionIds([]);
      }
      setChanged(true);
      makePreview.reset();
    },
    selectAssignments: (ids: string[]) => {
      if (confirmationUncertain) return;
      setAssignmentSelection([...new Set(ids)]);
      setAcknowledged(false);
      setChanged(true);
      makePreview.reset();
      confirm.reset();
    },
    selectSourceVersion: (planId: string, versionId: string) => {
      if (confirmationUncertain) return;
      setSourceVersionIds((ids) => [
        ...ids.filter((id) => versionsById.get(id)?.teaching_plan_id !== planId),
        ...(versionId ? [versionId] : []),
      ]);
      setAcknowledged(false);
      setChanged(true);
      makePreview.reset();
      confirm.reset();
    },
    clearSourceVersions: () => {
      if (confirmationUncertain) return;
      setSourceVersionIds([]);
      setAcknowledged(false);
      setChanged(true);
      makePreview.reset();
      confirm.reset();
    },
  };
}

export type YearRolloverModel = ReturnType<typeof useYearRollover>;
