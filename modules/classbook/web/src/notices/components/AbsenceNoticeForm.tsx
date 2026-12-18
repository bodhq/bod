import { CommandForm, DateTimePicker, Textarea } from "@bod/core";
import { ChildPicker } from "@bod/school";

import { useAbsenceNotice } from "../hooks/useAbsenceNotice";

export function AbsenceNoticeForm({
  studentId,
  onClose,
  onCreated,
}: {
  studentId: string;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const m = useAbsenceNotice(studentId, onCreated);
  return (
    <CommandForm
      title={m.t("notice.create")}
      presentation="dialog"
      values={{ ...m.values, resolvedStudent: m.student }}
      onClose={onClose}
      submitLabel={m.t(m.uncertain ? "notice.retry" : "notice.submit")}
      disabled={m.disabled}
      onSubmit={m.submit}
    >
      <p>{m.t("notice.hint")}</p>
      {!m.allowed && <p role="alert">{m.t("notice.notAllowed")}</p>}
      <fieldset disabled={m.uncertain} className="ui-stack">
        {m.parent && (
          <>
            <ChildPicker
              value={m.student}
              query={m.children}
              onChange={(student) => m.setValues({ ...m.values, student })}
            />
            {!m.student && m.children.isSuccess && !!m.children.data.length && (
              <p>{m.t("notice.selectChild")}</p>
            )}
          </>
        )}
        <div className="ui-form-grid">
          <DateTimePicker
            label={m.t("notice.starts")}
            value={m.values.starts}
            required
            onChange={(starts) => m.setValues({ ...m.values, starts })}
          />
          <DateTimePicker
            label={m.t("notice.ends")}
            value={m.values.ends}
            required
            onChange={(ends) => m.setValues({ ...m.values, ends })}
          />
        </div>
        {m.issue && !m.uncertain && <p role="alert">{m.t(m.issue)}</p>}
        <Textarea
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
