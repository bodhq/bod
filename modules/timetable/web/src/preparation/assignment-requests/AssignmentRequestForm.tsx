import {
  addDays,
  CommandForm,
  DateRangePicker,
  RecordPicker,
  Textarea,
  today,
  useRecordOptions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useAssignmentRequestActions } from "./api";

export function AssignmentRequestForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const command = useAssignmentRequestActions();
  const years = useRecordOptions("school_years");
  const groups = useRecordOptions("teaching_groups");
  const subjects = useRecordOptions("subjects");
  const [values, set] = useState({ group: "", year: "", subject: "", from: "", to: "", note: "" });
  const group = groups.rows.find((row) => row.id === values.group);
  const source = years.rows.find((row) => row.id === group?.school_year_id);
  const target = years.rows.find((row) => row.id === values.year);
  const next = years.rows
    .filter((row) => source && String(row.starts_on) >= String(source.ends_on))
    .sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)))[0];
  const available = years.allowed && groups.allowed && subjects.allowed;
  const valid =
    available &&
    target &&
    target.id === next?.id &&
    String(target.starts_on) > today() &&
    values.group &&
    values.subject &&
    values.from &&
    values.to &&
    values.from <= values.to &&
    values.from >= String(target.starts_on) &&
    addDays(values.to, 1) <= String(target.ends_on);
  return (
    <CommandForm
      presentation="dialog"
      title={t("assignmentRequests.create")}
      values={values}
      onClose={onClose}
      disabled={!valid}
      submitLabel={t("assignmentRequests.create")}
      onSubmit={() =>
        command.create({
          source_group_id: values.group,
          target_school_year_id: values.year,
          subject_id: values.subject,
          valid_from: values.from,
          valid_to: addDays(values.to, 1),
          note: values.note.trim() || null,
        })
      }
    >
      <p>{t("assignmentRequests.hint")}</p>
      {!available ? (
        <p role="status">{t("assignmentRequests.directory")}</p>
      ) : (
        <>
          <RecordPicker
            resource="teaching_groups"
            label={t("assignmentRequests.group")}
            value={[values.group].filter(Boolean)}
            onChange={(ids) => set({ ...values, group: ids[0] ?? "", year: "", from: "", to: "" })}
          />
          <RecordPicker
            resource="school_years"
            label={t("assignmentRequests.year")}
            filter={(row) => row.id === next?.id && String(row.starts_on) > today()}
            value={[values.year].filter(Boolean)}
            onChange={(ids) => {
              const year = years.rows.find((row) => row.id === ids[0]);
              set({
                ...values,
                year: ids[0] ?? "",
                from: year ? String(year.starts_on) : "",
                to: year ? addDays(String(year.ends_on), -1) : "",
              });
            }}
          />
          <p>{t("assignmentRequests.nextYear")}</p>
          <RecordPicker
            resource="subjects"
            label={t("assignmentRequests.subject")}
            value={[values.subject].filter(Boolean)}
            onChange={(ids) => set({ ...values, subject: ids[0] ?? "" })}
          />
          <DateRangePicker
            label={t("assignmentRequests.dates")}
            value={{ from: values.from, to: values.to }}
            onChange={(range) => set({ ...values, ...range })}
          />
          <Textarea
            label={t("assignmentRequests.note")}
            maxLength={10000}
            value={values.note}
            onChange={(event) => set({ ...values, note: event.target.value })}
          />
        </>
      )}
    </CommandForm>
  );
}
