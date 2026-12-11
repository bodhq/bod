import type { PolicyDraftCreate, PolicyDraftRead } from "@bod/api-client";

import {
  addDays,
  CommandForm,
  DateRangePicker,
  Input,
  RecordPicker,
  Textarea,
  useDomainCommand,
  useTranslation,
} from "@bod/core";
import { useState } from "react";
export function PolicyForm({
  previous,
  onClose,
}: {
  previous?: PolicyDraftRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const command = useDomainCommand("grading");
  const [v, set] = useState({
    year: previous?.school_year_id ?? "",
    subject: previous?.subject_id ?? "",
    title: previous?.title ?? "",
    source: previous?.source_document_reference ?? "",
    text: previous?.policy_text ?? "",
    from: previous?.effective_from ?? "",
    to: previous ? addDays(previous.effective_to, -1) : "",
  });
  return (
    <CommandForm
      title={t(previous ? "newPolicyVersion" : "newPolicy")}
      values={v}
      onClose={onClose}
      disabled={
        !v.year ||
        !v.title.trim() ||
        !v.source.trim() ||
        !v.text.trim() ||
        !v.from ||
        !v.to ||
        v.from > v.to
      }
      onSubmit={() => {
        const body: Omit<PolicyDraftCreate, "command_id"> = {
          school_year_id: v.year,
          subject_id: v.subject || null,
          title: v.title,
          source_document_reference: v.source,
          policy_text: v.text,
          effective_from: v.from,
          effective_to: addDays(v.to, 1),
          ...(previous
            ? { previous_id: previous.id, expected_previous_revision: previous.revision }
            : {}),
        };
        return command.mutateAsync({ path: "/api/v1/grading/policy-drafts", body });
      }}
    >
      {!previous && (
        <div className="ui-form-grid">
          <RecordPicker
            label={t("schoolYear")}
            resource="school_years"
            multiple={false}
            value={[v.year].filter(Boolean)}
            onChange={(ids) => set({ ...v, year: ids[0] ?? "" })}
          />
          <RecordPicker
            label={t("subject")}
            resource="subjects"
            multiple={false}
            value={[v.subject].filter(Boolean)}
            onChange={(ids) => set({ ...v, subject: ids[0] ?? "" })}
          />
        </div>
      )}
      <Input
        label={t("policyTitle")}
        value={v.title}
        required
        maxLength={200}
        onChange={(event) => set({ ...v, title: event.target.value })}
      />
      <Input
        label={t("policySource")}
        value={v.source}
        required
        maxLength={500}
        onChange={(event) => set({ ...v, source: event.target.value })}
      />
      <DateRangePicker
        label={t("policyEffective")}
        value={{ from: v.from, to: v.to }}
        onChange={(period) => set({ ...v, ...period })}
      />
      <Textarea
        label={t("policyText")}
        value={v.text}
        required
        maxLength={50000}
        rows={10}
        onChange={(event) => set({ ...v, text: event.target.value })}
      />
      <p>{t("policyDraftHint")}</p>
    </CommandForm>
  );
}
