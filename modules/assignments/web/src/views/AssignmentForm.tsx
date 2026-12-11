import type { AssignmentRead } from "@bod/api-client";

import {
  Checkbox,
  CommandForm,
  DateTimePicker,
  Input,
  RecordPicker,
  schoolInstant,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useAssignmentActions } from "../api";
export function AssignmentForm({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated?: (record: AssignmentRead) => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useAssignmentActions();
  const [v, set] = useState({
    group_id: "",
    subject_id: "",
    title: "",
    instructions: "",
    due_at: "",
    allow_late: false,
    allow_resubmission: true,
  });
  return (
    <CommandForm
      title={t("newAssignment")}
      submitLabel={t("saveDraft")}
      values={v}
      onClose={onClose}
      onSaved={onCreated ? (result) => onCreated(result as AssignmentRead) : undefined}
      disabled={
        !v.group_id || !v.subject_id || !v.due_at || !v.title.trim() || !v.instructions.trim()
      }
      onSubmit={() => actions.create({ ...v, due_at: schoolInstant(v.due_at) })}
    >
      <Input
        label={t("name")}
        value={v.title}
        onChange={(e) => set({ ...v, title: e.target.value })}
        required
        maxLength={200}
      />
      <RecordPicker
        resource="teaching_groups"
        label={t("group")}
        value={[v.group_id]}
        onChange={(ids) => set({ ...v, group_id: ids[0] ?? "" })}
      />
      <RecordPicker
        resource="subjects"
        label={t("subject")}
        value={[v.subject_id]}
        onChange={(ids) => set({ ...v, subject_id: ids[0] ?? "" })}
      />
      <Textarea
        label={t("instructions")}
        value={v.instructions}
        onChange={(e) => set({ ...v, instructions: e.target.value })}
        required
        maxLength={30000}
      />
      <DateTimePicker
        label={t("due")}
        value={v.due_at}
        onChange={(due_at) => set({ ...v, due_at })}
        required
      />
      <Checkbox
        label={t("allowLate")}
        checked={v.allow_late}
        onChange={(e) => set({ ...v, allow_late: e.target.checked })}
      />
      <Checkbox
        label={t("allowResubmission")}
        checked={v.allow_resubmission}
        onChange={(e) => set({ ...v, allow_resubmission: e.target.checked })}
      />
    </CommandForm>
  );
}
