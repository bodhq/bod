import type { AssignmentRequestChoice } from "@bod/api-client";

import { zAssignmentRequestCreate } from "@bod/api-client/zod.gen";
import {
  addDays,
  CommandForm,
  DateRangePicker,
  EmptyState,
  ErrorState,
  LoadingState,
  Select,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { type useAssignmentChoices, useAssignmentRequestActions } from "../api";

function courseKey(row: AssignmentRequestChoice) {
  return [row.source_group_id, row.subject_id, row.target_school_year_id].join(":");
}

export function AssignmentRequestForm({
  choices,
  onClose,
}: {
  choices: ReturnType<typeof useAssignmentChoices>;
  onClose: () => void;
}) {
  const { t } = useTranslation("timetable");
  const command = useAssignmentRequestActions();
  const [values, set] = useState({ course: "", from: "", to: "", note: "" });
  const chosen = choices.data?.find((row) => courseKey(row) === values.course);
  const valid =
    chosen &&
    values.from &&
    values.to &&
    values.from <= values.to &&
    values.from >= chosen.valid_from &&
    values.to < chosen.valid_to;
  return (
    <CommandForm
      feedback="sent"
      presentation="dialog"
      title={t("assignmentRequests.create")}
      values={values}
      onClose={onClose}
      disabled={!valid || !choices.isSuccess}
      submitLabel={t("assignmentRequests.create")}
      onSubmit={async () => {
        if (!chosen || !valid) throw new Error(t("assignmentRequests.outsideYear"));
        return command.create({
          source_group_id: chosen.source_group_id,
          target_school_year_id: chosen.target_school_year_id,
          subject_id: chosen.subject_id,
          valid_from: values.from,
          valid_to: addDays(values.to, 1),
          note: values.note.trim() || null,
        });
      }}
    >
      {choices.isPending ? (
        <LoadingState />
      ) : choices.isError ? (
        <ErrorState error={choices.error} onRetry={choices.refetch} />
      ) : !choices.data.length ? (
        <EmptyState title={t("assignmentRequests.none")} />
      ) : (
        <>
          <Select
            searchable
            required
            label={t("assignmentRequests.course")}
            value={values.course}
            onValueChange={(course) => {
              const selected = choices.data.find((row) => courseKey(row) === course);
              set({
                ...values,
                course,
                from: selected?.valid_from ?? "",
                to: selected ? addDays(selected.valid_to, -1) : "",
              });
            }}
          >
            <option value="">{t("assignmentRequests.choose")}</option>
            {choices.data.map((row) => (
              <option
                data-short-label={[row.source_group_name, row.target_school_year_name].join(", ")}
                data-category={row.subject_name}
                key={courseKey(row)}
                value={courseKey(row)}
              >
                {[row.source_group_name, row.subject_name, row.target_school_year_name].join(", ")}
              </option>
            ))}
          </Select>
          {chosen && (
            <DateRangePicker
              label={t("assignmentRequests.dates")}
              value={{ from: values.from, to: values.to }}
              error={
                values.from && values.to && !valid ? t("assignmentRequests.outsideYear") : undefined
              }
              onChange={(range) => set({ ...values, ...range })}
            />
          )}
          <Textarea
            label={t("assignmentRequests.note")}
            maxLength={zAssignmentRequestCreate.shape.note.unwrap().unwrap().maxLength ?? undefined}
            value={values.note}
            onChange={(e) => set({ ...values, note: e.target.value })}
          />
        </>
      )}
    </CommandForm>
  );
}
