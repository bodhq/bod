import type { AssignmentRead } from "@bod/api-client";

import { zAssignmentLifecycle, zAssignmentUpdate } from "@bod/api-client/zod.gen";
import {
  Checkbox,
  CommandForm,
  DateTimePicker,
  Input,
  localInstant,
  schoolInstant,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useAssignmentActions } from "../hooks/useAssignments";

export function AssignmentEditor({
  assignment,
  onClose,
}: {
  assignment: AssignmentRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useAssignmentActions();
  const [expectedRevision] = useState(assignment.revision);
  const [values, set] = useState({
    title: assignment.title,
    instructions: assignment.instructions,
    due: localInstant(assignment.due_at),
    late: assignment.allow_late,
    resubmit: assignment.allow_resubmission,
    reason: "",
  });
  let due = "";
  try {
    due = schoolInstant(values.due);
  } catch {
    due = "";
  }
  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t("workflow.edit")}
      values={values}
      onClose={onClose}
      disabled={
        !values.title.trim() ||
        !values.instructions.trim() ||
        !due ||
        (assignment.status === "published" && !values.reason.trim())
      }
      onSubmit={() =>
        actions.update(assignment.id, {
          title: values.title.trim(),
          instructions: values.instructions.trim(),
          due_at: due,
          allow_late: values.late,
          allow_resubmission: values.resubmit,
          reason: values.reason.trim() || null,
          expected_revision: expectedRevision,
        })
      }
    >
      <p>{t("workflow.editHint")}</p>
      <Input
        required
        maxLength={zAssignmentUpdate.shape.title.maxLength ?? undefined}
        label={t("name")}
        value={values.title}
        onChange={(event) => set({ ...values, title: event.target.value })}
      />
      <Textarea
        required
        maxLength={zAssignmentUpdate.shape.instructions.maxLength ?? undefined}
        label={t("instructions")}
        value={values.instructions}
        onChange={(event) => set({ ...values, instructions: event.target.value })}
      />
      <DateTimePicker
        required
        label={t("due")}
        value={values.due}
        onChange={(due) => set({ ...values, due })}
      />
      <Checkbox
        label={t("allowLate")}
        checked={values.late}
        onChange={(event) => set({ ...values, late: event.target.checked })}
      />
      <Checkbox
        label={t("allowResubmission")}
        checked={values.resubmit}
        onChange={(event) => set({ ...values, resubmit: event.target.checked })}
      />
      <Textarea
        required={assignment.status === "published"}
        maxLength={zAssignmentUpdate.shape.reason.unwrap().unwrap().maxLength ?? undefined}
        label={t("workflow.reason")}
        value={values.reason}
        onChange={(event) => set({ ...values, reason: event.target.value })}
      />
    </CommandForm>
  );
}

export function AssignmentStateForm({
  assignment,
  decision,
  onClose,
}: {
  assignment: AssignmentRead;
  decision: "withdraw" | "archive";
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useAssignmentActions();
  const [reason, setReason] = useState("");
  const [expectedRevision] = useState(assignment.revision);
  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t(decision === "withdraw" ? "workflow.withdraw" : "workflow.archive")}
      values={reason}
      onClose={onClose}
      disabled={!reason.trim()}
      submitTone={decision === "withdraw" ? "danger" : undefined}
      onSubmit={() =>
        actions.lifecycle(assignment.id, {
          decision,
          reason: reason.trim(),
          expected_revision: expectedRevision,
        })
      }
    >
      <p>{t(decision === "withdraw" ? "workflow.withdrawHint" : "workflow.archiveHint")}</p>
      <Textarea
        required
        maxLength={zAssignmentLifecycle.shape.reason.maxLength ?? undefined}
        label={t("workflow.reason")}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </CommandForm>
  );
}
