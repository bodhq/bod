import type { Row } from "@bod/core";

import {
  addDays,
  Button,
  Checkbox,
  ChoiceGroup,
  DatePicker,
  DateRangePicker,
  DateText,
  DetailList,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  RecordRow,
  rowLabel,
  Select,
  Textarea,
  usePermissions,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { useTeacherQualifications } from "../hooks/useTeacherQualifications";

type Props = { teachers: Row[]; subjects: Row[]; initialTeacher?: string };

export function TeacherQualifications(props: Props) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  if (!can("school.manage")) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("qualifications.title")}
      </Button>
      {open && <QualificationDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function QualificationDialog({
  teachers,
  subjects,
  initialTeacher = "",
  onClose,
}: Props & { onClose: () => void }) {
  const { t } = useTranslation("school");
  const m = useTeacherQualifications(initialTeacher, onClose);

  const values = m.draft?.values;
  return (
    <Dialog
      open
      title={t("qualifications.title")}
      description={t("qualifications.hint")}
      onClose={m.close}
      busy={m.pending}
      size="wide"
      showCancel={!m.draft}
    >
      <div className="ui-stack">
        {m.draft ? (
          <DetailList
            items={[
              {
                key: "teacher",
                label: t("qualifications.teacher"),
                value: rowLabel(teachers.find((row) => row.id === m.teacher) ?? {}),
              },
              {
                key: "subject",
                label: t("qualifications.subject"),
                value: rowLabel(subjects.find((row) => row.id === m.subject) ?? {}),
              },
            ]}
          />
        ) : (
          <fieldset disabled={m.pending} className="ui-form-grid">
            <Select
              searchable
              label={t("qualifications.teacher")}
              value={m.teacher}
              onValueChange={m.setTeacher}
            >
              <option value="">{t("qualifications.chooseTeacher")}</option>
              {teachers.map((teacher) => (
                <option key={String(teacher.id)} value={String(teacher.id)}>
                  {rowLabel(teacher)}
                </option>
              ))}
            </Select>
            <Select
              searchable
              label={t("qualifications.subject")}
              value={m.subject}
              onValueChange={m.setSubject}
            >
              <option value="">{t("qualifications.chooseSubject")}</option>
              {subjects.map((subject) => (
                <option key={String(subject.id)} value={String(subject.id)}>
                  {rowLabel(subject)}
                </option>
              ))}
            </Select>
          </fieldset>
        )}
        {!m.teacher || !m.subject ? (
          <EmptyState title={t("qualifications.choosePair")} />
        ) : m.history.isPending || m.detail.isPending ? (
          <LoadingState>{t("qualifications.loading")}</LoadingState>
        ) : m.history.isError || m.detail.isError ? (
          <ErrorState
            error={m.history.error ?? m.detail.error}
            onRetry={() => {
              void m.history.refetch();
              void m.detail.refetch();
            }}
          />
        ) : !m.draft && !m.pairCurrent ? (
          <ErrorState
            message={t("qualifications.changed")}
            onRetry={() => {
              void m.history.refetch();
              void m.detail.refetch();
            }}
          />
        ) : values ? (
          <form
            className="ui-stack"
            onSubmit={(event) => {
              event.preventDefault();
              if (m.valid) m.save.mutate();
            }}
          >
            <fieldset disabled={m.pending} className="ui-stack">
              <ChoiceGroup
                label={t("qualifications.status")}
                value={values.status}
                onChange={(status) => m.update({ status: status as typeof values.status })}
                options={[
                  { value: "qualified", label: t("qualifications.qualified") },
                  { value: "not_qualified", label: t("qualifications.notQualified") },
                ]}
              />
              {m.draft?.existing ? (
                <div className="ui-form-grid">
                  <DatePicker
                    label={t("qualifications.from")}
                    value={values.from}
                    onChange={() => {}}
                    disabled
                  />
                  <DatePicker
                    label={t("qualifications.to")}
                    value={values.to}
                    min={values.from}
                    description={t("qualifications.openEnd")}
                    onChange={(to) => m.update({ to })}
                  />
                </div>
              ) : (
                <DateRangePicker
                  allowOpenEnd
                  label={t("qualifications.period")}
                  value={{ from: values.from, to: values.to }}
                  onChange={m.update}
                />
              )}
              <Textarea
                required
                maxLength={1000}
                label={t("qualifications.source")}
                description={t("qualifications.sourceHint")}
                value={values.source}
                onChange={(event) => m.update({ source: event.target.value })}
              />
              {!m.draft?.existing && m.rows.length > 0 && (
                <Checkbox
                  label={t("qualifications.closePrevious")}
                  checked={values.closePrevious}
                  onChange={(event) => m.update({ closePrevious: event.target.checked })}
                />
              )}
            </fieldset>
            {m.save.isError && (
              <ErrorState
                error={m.errorMessage ? undefined : m.save.error}
                message={m.errorMessage}
              />
            )}
            <FormActions
              onSubmit={() => {
                if (m.valid) m.save.mutate();
              }}
              dirty={m.changed}
              pending={m.pending}
              disabled={!m.valid}
              onCancel={m.discard}
              submitLabel={t("qualifications.save")}
            />
          </form>
        ) : (
          <>
            <div className="page-actions">
              <Button disabled={m.pending || m.detail.isFetching} onClick={() => m.open()}>
                {t("qualifications.add")}
              </Button>
            </div>
            {m.remove.isError && <ErrorState error={m.remove.error} />}
            {m.rows.length ? (
              <ul className="ui-plain-list">
                {m.rows.map((row) => (
                  <RecordRow
                    key={`${row.subject_id}:${row.valid_from}`}
                    title={
                      <ValueGroup>
                        <DateText value={row.valid_from ?? ""} />
                        <span>
                          {row.valid_to
                            ? t("qualifications.until")
                            : t("qualifications.withoutEnd")}
                        </span>
                        {row.valid_to && <DateText value={addDays(row.valid_to, -1)} />}
                      </ValueGroup>
                    }
                    actions={
                      <>
                        <Button
                          variant="secondary"
                          disabled={m.pending || m.detail.isFetching}
                          onClick={() => m.open(row)}
                        >
                          {t("qualifications.edit")}
                        </Button>
                        <Button
                          variant="secondary"
                          tone="danger"
                          disabled={m.pending || m.detail.isFetching}
                          onClick={() => m.deleteRow(row)}
                        >
                          {t("qualifications.remove")}
                        </Button>
                      </>
                    }
                  >
                    <ValueText tone={row.status === "not_qualified" ? "warning" : undefined}>
                      {t(
                        row.status === "qualified"
                          ? "qualifications.qualified"
                          : row.status === "not_qualified"
                            ? "qualifications.notQualified"
                            : "qualifications.unknown",
                      )}
                    </ValueText>
                    <p>{row.source}</p>
                  </RecordRow>
                ))}
              </ul>
            ) : (
              <EmptyState
                title={t("qualifications.empty")}
                description={t("qualifications.emptyHint")}
              />
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
