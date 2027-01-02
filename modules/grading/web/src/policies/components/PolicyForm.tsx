import type { PolicyDraftCreate, PolicyDraftRead } from "@bod/api-client";

import { zPolicyDraftCreate } from "@bod/api-client/zod.gen";
import {
  addDays,
  CommandForm,
  DateRangePicker,
  ErrorState,
  FormGrid,
  Input,
  RecordPicker,
  Select,
  Textarea,
  useDomainCommand,
  useRecordOptions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

// pro upravu pravidel hodnoceni, pro jejich kontrolu pouzij PolicyReview.
export function PolicyForm({
  previous,
  initialYear,
  onSaved,
  onClose,
}: {
  previous?: PolicyDraftRead;
  initialYear: string;
  onSaved: (year: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const command = useDomainCommand("grading");
  const subjects = useRecordOptions("subjects");
  const years = useRecordOptions("school_years");
  function dates(id: string) {
    const row = years.rows.find((item) => item.id === id);
    return {
      from: String(row?.starts_on ?? ""),
      to: row?.ends_on ? addDays(String(row.ends_on), -1) : "",
    };
  }
  const [v, set] = useState(() => ({
    year: previous?.school_year_id ?? initialYear,
    subject: previous?.subject_id ?? "",
    title: previous?.title ?? "",
    source: previous?.source_document_reference ?? "",
    text: previous?.policy_text ?? "",
    ...(previous
      ? { from: previous.effective_from, to: addDays(previous.effective_to, -1) }
      : dates(initialYear)),
  }));
  return (
    <CommandForm
      presentation="dialog"
      title={t(previous ? "newPolicyVersion" : "newPolicy")}
      values={v}
      onSaved={() => onSaved(v.year)}
      onClose={onClose}
      disabled={
        (!previous && (subjects.isLoading || subjects.isError)) ||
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
        <FormGrid>
          <RecordPicker
            label={t("schoolYear")}
            resource="school_years"
            multiple={false}
            value={[v.year].filter(Boolean)}
            onChange={(ids) => set({ ...v, year: ids[0] ?? "", ...dates(ids[0] ?? "") })}
          />
          {subjects.isError ? (
            <ErrorState error={subjects.error} onRetry={subjects.refetch} />
          ) : (
            <Select
              searchable
              label={t("subject")}
              disabled={subjects.isLoading}
              value={v.subject}
              onValueChange={(subject) => set({ ...v, subject })}
            >
              <option value="">{t("allSubjects")}</option>
              {subjects.rows
                .filter((row) => row.is_active !== false)
                .map((row) => (
                  <option key={String(row.id)} value={String(row.id)}>
                    {String(row.name ?? t("unknownSubject"))}
                  </option>
                ))}
            </Select>
          )}
        </FormGrid>
      )}
      <FormGrid>
        <Input
          label={t("policyTitle")}
          value={v.title}
          required
          maxLength={zPolicyDraftCreate.shape.title.maxLength ?? undefined}
          onChange={(event) => set({ ...v, title: event.target.value })}
        />
        <Input
          label={t("policySource")}
          value={v.source}
          required
          maxLength={zPolicyDraftCreate.shape.source_document_reference.maxLength ?? undefined}
          onChange={(event) => set({ ...v, source: event.target.value })}
        />
      </FormGrid>
      <DateRangePicker
        label={t("policyEffective")}
        value={{ from: v.from, to: v.to }}
        onChange={(period) => set({ ...v, ...period })}
      />
      <Textarea
        label={t("policyText")}
        value={v.text}
        required
        maxLength={zPolicyDraftCreate.shape.policy_text.maxLength ?? undefined}
        rows={10}
        onChange={(event) => set({ ...v, text: event.target.value })}
      />
      <p>{t("policyDraftHint")}</p>
    </CommandForm>
  );
}
