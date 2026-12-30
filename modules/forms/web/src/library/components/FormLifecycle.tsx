import type { FormVersionRead, ManageVersion } from "@bod/api-client";

import {
  ChoiceGroup,
  CommandForm,
  DateTimePicker,
  schoolInstant,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useFormActions } from "../api";
import { formLimits } from "../field-contract";

export function FormLifecycle({ form, onClose }: { form: FormVersionRead; onClose: () => void }) {
  const { t } = useTranslation("forms");
  const actions = useFormActions();
  const [values, set] = useState({
    decision: "extend" as ManageVersion["decision"],
    reason: "",
    due_at: "",
  });
  const options = [
    ...(form.status === "published" ? [{ value: "close" as const, label: t("closeForm") }] : []),
    { value: "extend" as const, label: t("extendForm") },
    { value: "archive" as const, label: t("archiveForm") },
  ];
  return (
    <CommandForm
      title={t("manageForm")}
      values={values}
      onClose={onClose}
      feedback={values.decision === "archive" ? "archived" : "saved"}
      submitLabel={t(
        values.decision === "close"
          ? "closeForm"
          : values.decision === "archive"
            ? "archiveForm"
            : "extendForm",
      )}
      submitTone={values.decision === "extend" ? undefined : "danger"}
      disabled={!values.reason.trim() || (values.decision === "extend" && !values.due_at)}
      onSubmit={() =>
        actions.lifecycle(form.id, {
          decision: values.decision,
          reason: values.reason.trim(),
          due_at: values.decision === "extend" ? schoolInstant(values.due_at) : null,
          expected_revision: form.revision,
        })
      }
    >
      <ChoiceGroup
        label={t("manageForm")}
        value={values.decision}
        onChange={(decision) => set({ ...values, decision })}
        options={options}
      />
      <p>{t("lifecycleHint")}</p>
      {values.decision === "extend" && (
        <DateTimePicker
          label={t("due")}
          value={values.due_at}
          onChange={(due_at) => set({ ...values, due_at })}
          required
        />
      )}
      <Textarea
        required
        label={t("reason")}
        value={values.reason}
        maxLength={formLimits.reason}
        onChange={(event) => set({ ...values, reason: event.target.value })}
      />
    </CommandForm>
  );
}
