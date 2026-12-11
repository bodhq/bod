import {
  Button,
  ErrorState,
  Input,
  useDiscardChanges,
  useRecordOptions,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useState } from "react";

import { useGradeActions } from "../api";

export function GradeEntry({
  group,
  subject,
  student,
  date,
  onClose,
}: {
  group: string;
  subject: string;
  student: string;
  date: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("grading");
  const groups = useRecordOptions("teaching_groups");
  const years = useRecordOptions("school_years");
  const actions = useGradeActions();
  const [value, setValue] = useState("");
  useUnsavedChanges(!!value);
  const cancel = useDiscardChanges(!!value, actions.isPending, onClose);
  const yearId = groups.rows.find((row) => row.id === group)?.school_year_id;
  const year = years.rows.find((row) => row.id === yearId);
  return (
    <form
      className="ui-stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (
          actions.isPending ||
          !year ||
          date < String(year.starts_on) ||
          date >= String(year.ends_on) ||
          !["1", "2", "3", "4", "5"].includes(value)
        )
          return;
        try {
          await actions.create({
            group_id: group,
            subject_id: subject,
            student_id: student,
            graded_on: date,
            period_from: String(year.starts_on),
            period_to: String(year.ends_on),
            scale: ["1", "2", "3", "4", "5"],
            value,
            comment: null,
          });
          onClose();
        } catch {}
      }}
    >
      <Input
        label={t("value")}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        inputMode="numeric"
        maxLength={1}
        required
        autoFocus
        disabled={actions.isPending}
      />
      {actions.isError && <ErrorState error={actions.error} />}
      {year && (date < String(year.starts_on) || date >= String(year.ends_on)) && (
        <p role="alert">{t("dateOutsidePeriod")}</p>
      )}
      {!year && !years.isLoading && <p role="alert">{t("missingSchoolYear")}</p>}
      <div className="page-actions">
        <Button variant="secondary" disabled={actions.isPending} onClick={cancel}>
          {t("cancelEntry")}
        </Button>
        <Button
          type="submit"
          isLoading={actions.isPending}
          disabled={
            !year ||
            date < String(year.starts_on) ||
            date >= String(year.ends_on) ||
            !["1", "2", "3", "4", "5"].includes(value)
          }
        >
          {t("saveDraft")}
        </Button>
      </div>
    </form>
  );
}
