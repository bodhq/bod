import {
  addDays,
  CommandForm,
  DateTimePicker,
  schoolInstant,
  Textarea,
  today,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { ChildPicker, useChildren } from "@bod/school";
import { useState } from "react";

import { useNoticeActions } from "./api";
export function AbsenceNoticeForm({
  studentId,
  onClose,
}: {
  studentId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("classbook");
  const user = useAuthUser();
  const { parent, children } = useChildren();
  const actions = useNoticeActions();
  const [v, set] = useState({
    student: studentId || user?.id || "",
    starts: `${addDays(today(), 1)}T08:00`,
    ends: `${addDays(today(), 1)}T14:00`,
    reason: "",
  });
  const student = parent
    ? (children.data?.find((child) => child.student_id === v.student)?.student_id ??
      children.data?.[0]?.student_id ??
      "")
    : (user?.id ?? "");
  let start = "",
    end = "";
  try {
    start = schoolInstant(v.starts);
    end = schoolInstant(v.ends);
  } catch {
    /* neuplne datum zatim nelze odeslat */
  }
  return (
    <CommandForm
      title={t("notice.create")}
      presentation="dialog"
      values={v}
      onClose={onClose}
      submitLabel={t("notice.submit")}
      disabled={
        !student ||
        !v.reason.trim() ||
        !start ||
        !end ||
        start >= end ||
        Date.parse(start) < Date.now() ||
        Date.parse(end) - Date.parse(start) > 366 * 86400000
      }
      onSubmit={() =>
        actions.announce({
          student_id: student,
          starts_at: schoolInstant(v.starts),
          ends_at: schoolInstant(v.ends),
          reason: v.reason,
        })
      }
    >
      <p>{t("notice.hint")}</p>
      {parent && (
        <ChildPicker
          value={student}
          query={children}
          onChange={(student) => set({ ...v, student })}
        />
      )}
      <div className="ui-form-grid">
        <DateTimePicker
          label={t("notice.starts")}
          value={v.starts}
          required
          onChange={(starts) => set({ ...v, starts })}
        />
        <DateTimePicker
          label={t("notice.ends")}
          value={v.ends}
          required
          onChange={(ends) => set({ ...v, ends })}
        />
      </div>
      <Textarea
        label={t("excuses.requestReason")}
        value={v.reason}
        required
        maxLength={10000}
        onChange={(event) => set({ ...v, reason: event.target.value })}
      />
    </CommandForm>
  );
}
