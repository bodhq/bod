import type { OutcomeRead } from "@bod/api-client";

import { zSetOutcome } from "@bod/api-client/zod.gen";
import { CommandForm, FormGrid, Select, Textarea, useTranslation } from "@bod/core";
import { useState } from "react";

import { useAssessmentActions } from "../api";

export function OutcomeEditor({
  assessmentId,
  outcome,
  name,
  onClose,
}: {
  assessmentId: string;
  outcome: OutcomeRead;
  name: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const actions = useAssessmentActions();
  const [values, set] = useState({ status: outcome.status, note: outcome.note ?? "", reason: "" });
  return (
    <CommandForm
      presentation="dialog"
      title={t("outcomeCorrectionFor", { name })}
      values={values}
      onClose={onClose}
      disabled={!values.reason.trim()}
      submitLabel={t("saveCorrection")}
      onSubmit={() =>
        actions.outcome(assessmentId, {
          student_id: outcome.student_id,
          status: values.status,
          note: values.note || null,
          reason: values.reason,
          expected_revision: outcome.revision,
        })
      }
    >
      <Select
        label={t("value")}
        value={values.status}
        onValueChange={(status) => {
          if (status === "absent" || status === "not_graded" || status === "void")
            set({ ...values, status });
        }}
      >
        {(["absent", "not_graded", "void"] as const).map((status) => (
          <option key={status} value={status}>
            {t(status)}
          </option>
        ))}
      </Select>
      <FormGrid>
        <Textarea
          label={t("resultNote")}
          maxLength={zSetOutcome.shape.note.unwrap().unwrap().maxLength ?? undefined}
          value={values.note}
          onChange={(event) => set({ ...values, note: event.target.value })}
        />
        <Textarea
          label={t("correctionReason")}
          maxLength={zSetOutcome.shape.reason.maxLength ?? undefined}
          required
          value={values.reason}
          onChange={(event) => set({ ...values, reason: event.target.value })}
        />
      </FormGrid>
    </CommandForm>
  );
}
