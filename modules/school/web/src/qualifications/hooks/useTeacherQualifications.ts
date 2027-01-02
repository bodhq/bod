import type { QualificationRead } from "@bod/api-client/types.gen";

import { zQualificationWrite } from "@bod/api-client/zod.gen";
import {
  addDays,
  isSchoolDate,
  today,
  useAuthStore,
  useConfirm,
  useDiscardChanges,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { qualificationApi } from "../api";

type Values = {
  status: "qualified" | "not_qualified";
  from: string;
  to: string;
  source: string;
  closePrevious: boolean;
};

type Draft = {
  values: Values;
  initial: Values;
  revision: string;
  commandId: string;
  existing: boolean;
};

export function useTeacherQualifications(initialTeacher: string, onClose: () => void) {
  const { t } = useTranslation("school");
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const [teacher, setTeacher] = useState(initialTeacher);
  const [subject, setSubject] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const checkSession = () => {
    if (session !== useAuthStore.getState().sessionVersion)
      throw new Error(t("qualifications.sessionChanged"));
  };
  const history = useQuery({
    queryKey: [...workspaceKey, "teacher-qualifications", session, teacher],
    queryFn: ({ signal }) => qualificationApi.list(teacher, signal),
    enabled: !!teacher,
  });
  const detail = useQuery({
    queryKey: [...workspaceKey, "teacher-qualification-pair", session, teacher, subject],
    queryFn: ({ signal }) => qualificationApi.detail(teacher, subject, signal),
    enabled: !!teacher && !!subject,
    staleTime: 0,
  });
  const rows = (history.data ?? [])
    .filter((row) => row.subject_id === subject)
    .sort((a, b) => (b.valid_from ?? "").localeCompare(a.valid_from ?? ""));
  const pairCurrent =
    !!detail.data &&
    detail.data.teacher_id === teacher &&
    detail.data.subject_id === subject &&
    rows.every((row) => row.teacher_id === teacher) &&
    (rows.length
      ? rows.every((row) => row.revision === detail.data.revision)
      : detail.data.status === "unknown");
  const changed = !!draft && JSON.stringify(draft.values) !== JSON.stringify(draft.initial);
  const update = (patch: Partial<Values>) =>
    setDraft(
      (current) =>
        current && {
          ...current,
          values: { ...current.values, ...patch },
          commandId: crypto.randomUUID(),
        },
    );
  const finish = () => refresh();
  const save = useMutation({
    retry: false,
    mutationFn: async () => {
      checkSession();
      if (!draft) throw new Error(t("qualifications.invalid"));
      const value = draft.values;
      const response = await qualificationApi.save(teacher, subject, {
        command_id: draft.commandId,
        expected_revision: draft.revision,
        status: value.status,
        valid_from: value.from,
        valid_to: value.to ? addDays(value.to, 1) : null,
        source: value.source.trim(),
        close_previous: value.closePrevious,
      });
      checkSession();
      return response;
    },
    onSuccess: async () => {
      setDraft(null);
      await finish();
    },
  });
  const remove = useMutation({
    retry: false,
    mutationFn: async ({ row, commandId }: { row: QualificationRead; commandId: string }) => {
      checkSession();
      const response = await qualificationApi.remove(teacher, subject, {
        command_id: commandId,
        expected_revision: row.revision,
        valid_from: row.valid_from,
      });
      checkSession();
      return response;
    },
    onSuccess: finish,
  });
  const pending = save.isPending || remove.isPending;
  const discard = useDiscardChanges(changed, pending, () => {
    setDraft(null);
    save.reset();
  });
  const close = useDiscardChanges(changed, pending, onClose);
  const open = (row?: QualificationRead) => {
    if (!detail.data || detail.isFetching || !history.isSuccess || !pairCurrent) return;
    const values: Values = {
      status: row?.status === "not_qualified" ? "not_qualified" : "qualified",
      from: row?.valid_from ?? today(),
      to: row?.valid_to ? addDays(row.valid_to, -1) : "",
      source: row?.source ?? "",
      closePrevious: false,
    };
    save.reset();
    remove.reset();
    setDraft({
      values,
      initial: values,
      revision: detail.data.revision,
      commandId: crypto.randomUUID(),
      existing: !!row,
    });
  };
  const reason = save.error && "reason" in save.error ? String(save.error.reason) : "";
  return {
    teacher,
    subject,
    setTeacher: (value: string) => {
      setTeacher(value);
      setSubject("");
      remove.reset();
    },
    setSubject: (value: string) => {
      setSubject(value);
      remove.reset();
    },
    history,
    detail,
    rows,
    pairCurrent,
    draft,
    update,
    changed,
    pending,
    save,
    remove,
    open,
    discard,
    close,
    sourceLimit: zQualificationWrite.shape.source.maxLength ?? undefined,
    valid:
      !!draft &&
      changed &&
      isSchoolDate(draft.values.from) &&
      (!draft.values.to ||
        (isSchoolDate(draft.values.to) && draft.values.to >= draft.values.from)) &&
      zQualificationWrite.shape.source.safeParse(draft.values.source.trim()).success,
    errorMessage:
      reason === "qualification_overlap"
        ? t("qualifications.overlap")
        : reason === "stale_revision"
          ? t("qualifications.stale")
          : undefined,
    deleteRow: (row: QualificationRead) => {
      const commandId = crypto.randomUUID();
      confirm({
        title: t("qualifications.remove"),
        description: t("qualifications.removeHint"),
        destructive: true,
        confirmLabel: t("qualifications.remove"),
        feedback: "removed",
        onConfirm: () => remove.mutateAsync({ row, commandId }).then(() => {}),
      });
    },
  };
}
