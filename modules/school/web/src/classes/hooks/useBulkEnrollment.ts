import type {
  EnrollmentTransferPreview,
  EnrollmentTransferPreviewRequest,
  EnrollmentTransferResult,
  SchoolMembership,
} from "@bod/api-client";
import type { ApiError } from "@bod/core";

import {
  zEnrollmentTransferConfirm,
  zEnrollmentTransferPreviewRequest,
} from "@bod/api-client/zod.gen";
import {
  addDays,
  recordQueries,
  requireValue,
  useAuthStore,
  useRecordCatalog,
  useRecordScope,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { useUnassignedStudents } from "../../groups/hooks/useUnassignedStudents";
import { previewEnrollments, useEnrollmentCommand } from "../enrollment-api";

export const enrollmentLimit = requireValue(
  zEnrollmentTransferPreviewRequest.shape.transfers.toJSONSchema().maxItems,
);

function matchesTransfers(
  request: EnrollmentTransferPreviewRequest,
  response: EnrollmentTransferPreview | EnrollmentTransferResult,
) {
  return (
    response.school_year_id === request.school_year_id &&
    response.effective_on === request.effective_on &&
    response.rows.length === request.transfers.length &&
    request.transfers.every((transfer, index) => {
      const row = response.rows[index];
      return (
        row?.student_id === transfer.student_id && row.target_class_id === transfer.target_class_id
      );
    })
  );
}

export interface EnrollmentContext {
  student?: { id: string; name: string } & (
    | { classId: string }
    | { enrollments: SchoolMembership[] }
  );
  date?: string;
  target?: string;
}

export function useBulkEnrollment(context: EnrollmentContext = {}) {
  const { t } = useTranslation("school");
  const scope = useRecordScope();
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const checkSession = () => {
    if (session !== useAuthStore.getState().sessionVersion)
      throw new Error(t("enrollment.sessionChanged"));
  };
  const year = String(scope?.defaults.school_year_id ?? "");
  const [date, setDate] = useState(context.date ?? scope?.interval.start ?? "");
  const [lastDay, setLastDay] = useState("");
  const validDate =
    (!lastDay || (lastDay >= date && lastDay < (scope?.interval.end ?? ""))) &&
    !!year &&
    !!date &&
    date >= (scope?.interval.start ?? "") &&
    date < (scope?.interval.end ?? "");
  const classes = useQuery(recordQueries.all(getResource("classes")));
  const candidates = useUnassignedStudents(year, validDate ? date : "", !context.student);
  const command = useEnrollmentCommand();
  const [target, setTarget] = useState(context.target ?? "");
  const [selected, setSelected] = useState<string[]>(context.student ? [context.student.id] : []);
  const [offset, setOffset] = useState(0);
  const [saved, setSaved] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    request: EnrollmentTransferPreviewRequest;
    data: EnrollmentTransferPreview;
  } | null>(null);
  const [closeMemberships, setCloseMemberships] = useState<string[]>([]);
  const [retireEnrollments, setRetireEnrollments] = useState<string[]>([]);
  const sourceAt = (day: string) => {
    const student = context.student;
    if (!student || "classId" in student) return student?.classId;
    return student.enrollments.find(
      (row) =>
        row.school_year_id === year &&
        row.valid_from <= day &&
        (!row.valid_to || day < row.valid_to),
    )?.target_id;
  };
  const sourceId = sourceAt(date);
  const availableClasses = (classes.data ?? []).filter(
    (row) => row.school_year_id === year && row.id !== sourceId,
  );
  const preview = useMutation({
    retry: false,
    mutationFn: async () => {
      checkSession();
      if (
        !validDate ||
        !selected.length ||
        selected.length > enrollmentLimit ||
        !availableClasses.some((row) => row.id === target)
      )
        throw new Error(t("enrollment.invalidSelection", { limit: enrollmentLimit }));
      const request: EnrollmentTransferPreviewRequest = snapshot
        ? {
            ...snapshot.request,
            close_membership_ids: closeMemberships,
            retire_enrollment_ids: retireEnrollments,
          }
        : {
            school_year_id: year,
            effective_on: date,
            ...(lastDay ? { valid_to: addDays(lastDay, 1) } : {}),
            transfers: selected.map((student) => ({
              student_id: student,
              target_class_id: target,
            })),
            close_membership_ids: [],
            retire_enrollment_ids: [],
          };
      const data = await previewEnrollments(request);
      checkSession();
      if (
        !matchesTransfers(request, data) ||
        data.planned_until !== (request.valid_to ?? scope?.interval.end) ||
        !zEnrollmentTransferConfirm.shape.expected_revision.safeParse(data.preview_revision)
          .success ||
        (data.confirmation_available &&
          (data.conflict_count || data.rows.some((row) => row.conflicts.length)))
      )
        throw new Error(t("enrollment.stale"));
      return { request, data };
    },
    onSuccess: (value) => {
      setSnapshot(value);
      setCloseMemberships(value.request.close_membership_ids ?? []);
      setRetireEnrollments(value.request.retire_enrollment_ids ?? []);
      setOffset(0);
      assign.reset();
    },
  });
  const resolutionChanged =
    !!snapshot &&
    (JSON.stringify(closeMemberships) !==
      JSON.stringify(snapshot.request.close_membership_ids ?? []) ||
      JSON.stringify(retireEnrollments) !==
        JSON.stringify(snapshot.request.retire_enrollment_ids ?? []));
  const assign = useMutation({
    retry: false,
    mutationFn: async () => {
      checkSession();
      if (!snapshot?.data.confirmation_available || resolutionChanged)
        throw new Error(t("enrollment.blocked"));
      let result: EnrollmentTransferResult;
      try {
        result = await command.confirm({
          ...snapshot.request,
          expected_revision: snapshot.data.preview_revision,
        });
      } catch (error) {
        const failure = error as ApiError;
        if (failure.code !== "RESOURCE_CONFLICT") throw error;
        throw Object.assign(new Error(t("enrollment.stale"), { cause: error }), {
          code: failure.code,
          reason: failure.reason,
          context: failure.context,
          status: failure.status,
        });
      }
      checkSession();
      if (!matchesTransfers(snapshot.request, result)) throw new Error(t("enrollment.stale"));
      return result;
    },
    onSuccess: (result) => {
      setSaved(result.rows.length);
      setSelected([]);
      void refresh();
    },
  });
  const failure = assign.error as ApiError | null;
  const uncertain = assign.isError && (!failure?.status || failure.status >= 500);
  const edit = () => {
    if (uncertain || assign.isPending) return;
    setSnapshot(null);
    setCloseMemberships([]);
    setRetireEnrollments([]);
    preview.reset();
    assign.reset();
  };
  const toggle = (setter: typeof setCloseMemberships, id: string, checked: boolean) =>
    setter((ids) => (checked ? [...new Set([...ids, id])] : ids.filter((value) => value !== id)));
  const dirty =
    !saved &&
    (!!lastDay ||
      (context.student
        ? !!target || date !== (context.date ?? scope?.interval.start ?? "")
        : selected.length > 0));
  useUnsavedChanges(dirty);
  return {
    t,
    dirty,
    scope,
    context,
    date,
    validDate,
    lastDay,
    setLastDay,
    setDate: (value: string) => {
      setDate(value);
      if (!context.student) setSelected([]);
      if (target === sourceAt(value)) setTarget("");
      edit();
      setOffset(0);
    },
    classes,
    candidates,
    sourceId,
    availableClasses,
    target,
    setTarget,
    selected,
    setSelected,
    offset,
    setOffset,
    preview,
    snapshot,
    assign,
    saved,
    resolutionChanged,
    closeMemberships,
    retireEnrollments,
    uncertain,
    rejected: failure?.status === 422,
    needsPreview:
      resolutionChanged || !snapshot?.data.confirmation_available || (assign.isError && !uncertain),
    edit,
    toggleMembership: (id: string, checked: boolean) => toggle(setCloseMemberships, id, checked),
    toggleEnrollment: (id: string, checked: boolean) => toggle(setRetireEnrollments, id, checked),
    pending: preview.isPending || assign.isPending,
  };
}

export type EnrollmentModel = ReturnType<typeof useBulkEnrollment>;
