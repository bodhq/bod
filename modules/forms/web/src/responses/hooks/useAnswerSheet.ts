import type { FormField } from "@bod/api-client";
import type { Answer, PendingFiles } from "../answers";

import { useAttachmentUploads } from "@bod/core";
import { useState } from "react";

import { useFieldRules } from "../../library/api";
import { withFieldDefaults } from "../../library/field-contract";
import { answerSheet, pendingFiles, readAnswers } from "../answers";

export function useAnswerSheet(fields: FormField[], initial: Record<string, unknown> = {}) {
  const [values, setValues] = useState(() => readAnswers(initial));
  const [files, setFiles] = useState<PendingFiles>({});
  const [saved, setSaved] = useState(() => JSON.stringify(values));
  const upload = useAttachmentUploads();
  const rules = useFieldRules();
  const sheet = answerSheet(
    fields.map((field) => withFieldDefaults(field, rules.data)),
    values,
    files,
  );
  const [failure, setFailure] = useState<{ id: string; error: unknown }>();
  const [uploading, setUploading] = useState(false);
  const update = (id: string, value: Answer) => {
    setFailure(undefined);
    setValues((old) => ({ ...old, [id]: value }));
  };
  const select = (id: string, selected: File[]) => {
    setFailure(undefined);
    setFiles((old) => ({ ...old, [id]: selected }));
  };
  async function prepare() {
    setFailure(undefined);
    const answers = { ...sheet.answers };
    for (const field of sheet.visible) {
      const queued = pendingFiles(files, field.id);
      if (field.type !== "file" || !queued?.length) continue;
      const previous = answers[field.id];
      const ids = Array.isArray(previous) ? [...previous] : [];
      setUploading(true);
      try {
        answers[field.id] = [...ids, ...(await upload(queued))];
      } catch (error) {
        setFailure({ id: field.id, error });
        throw error;
      } finally {
        setUploading(false);
      }
    }
    return answers;
  }
  function restore(answers: Record<string, unknown>) {
    const next = readAnswers(answers);
    setValues(next);
    setSaved(JSON.stringify(next));
    setFiles({});
    setFailure(undefined);
  }
  function markSaved(answers: typeof sheet.answers) {
    // pri navratu do vetve zachovame rozpracovane hodnoty jen v tomto editoru
    const next = { ...values };
    const remaining = { ...files };
    for (const { id, type } of sheet.visible) {
      if (type !== "file" || !pendingFiles(remaining, id).length) continue;
      next[id] = answers[id] ?? [];
      delete remaining[id];
    }
    setValues(next);
    setFiles(remaining);
    setSaved(JSON.stringify(next));
  }
  return {
    rules,
    ...sheet,
    values,
    files,
    select,
    update,
    prepare,
    markSaved,
    restore,
    failure,
    uploading,
    changed:
      JSON.stringify(values) !== saved ||
      sheet.visible.some((field) => !!pendingFiles(files, field.id)?.length),
  };
}
