import { CommandForm, DateTimeRangePicker, Textarea } from "@bod/core";
import { ChildPicker } from "@bod/school";

import { useAbsenceNotice } from "../hooks/useAbsenceNotice";

export function AbsenceNoticeForm({
  studentId,
  onClose,
  onCreated,
}: {
  studentId: string;
  onClose: () => void;
  onCreated?: (id: string, student: string) => void;
}) {
  const m = useAbsenceNotice(studentId, onCreated);
  return (
    <CommandForm
      title={m.t("notice.create")}
      presentation="dialog"
      values={{ ...m.values, resolvedStudent: m.student }}
      onClose={onClose}
      feedback="sent"
      submitLabel={m.t(m.uncertain ? "notice.retry" : "notice.submit")}
      disabled={m.disabled}
      onSubmit={m.submit}
    >
      <p className="panel-description">{m.t("notice.hint")}</p>
      {!m.allowed && <p role="alert">{m.t("notice.notAllowed")}</p>}
      <fieldset disabled={m.uncertain} className="ui-stack">
        {m.parent && (
          <>
            <ChildPicker
              value={m.student || m.values.student}
              query={m.children}
              onChange={(student) => m.setValues({ ...m.values, student })}
            />
            {!m.student &&
              !m.values.student &&
              m.children.isSuccess &&
              !!m.children.data.length && <p>{m.t("notice.selectChild")}</p>}
          </>
        )}
        <DateTimeRangePicker
          label={m.t("notice.period")}
          required
          value={{ from: m.values.starts, to: m.values.ends }}
          onChange={({ from: starts, to: ends }) => m.setValues({ ...m.values, starts, ends })}
        />
        {m.issue && !m.uncertain && <p role="alert">{m.t(m.issue)}</p>}
        <Textarea
          rows={3}
          label={m.t("excuses.requestReason")}
          value={m.values.reason}
          required
          maxLength={10000}
          onChange={(event) => m.setValues({ ...m.values, reason: event.target.value })}
        />
      </fieldset>
      {m.uncertain && <p role="alert">{m.t("notice.uncertain")}</p>}
    </CommandForm>
  );
}
