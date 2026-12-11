import {
  Button,
  Checkbox,
  DataTable,
  DatePicker,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  Pagination,
  RecordRow,
  rowLabel,
  Select,
  StepProgress,
  useDiscardChanges,
  usePermissions,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { useBulkEnrollment } from "./useBulkEnrollment";
export function BulkEnrollment() {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  if (!can("school.manage")) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("enrollment.open")}
      </Button>
      {open && <EnrollmentDialog onClose={() => setOpen(false)} />}
    </>
  );
}
function EnrollmentDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("school");
  const m = useBulkEnrollment();
  const close = useDiscardChanges(m.selected.length > 0, m.assign.isPending, onClose);
  const reviewing = !!m.preview.data;
  const offset = Math.min(m.offset, Math.max(0, Math.floor((m.visible.length - 1) / 50) * 50));
  const page = m.visible.slice(offset, offset + 50);
  const ids = m.visible.map((student) => student.id);
  const all = ids.length > 0 && ids.every((id) => m.selected.includes(id));
  return (
    <Dialog
      open
      size="wide"
      title={t("enrollment.title")}
      description={t("enrollment.atomicHint")}
      onClose={close}
      busy={m.assign.isPending}
    >
      <div className="ui-stack">
        <StepProgress
          steps={[t("enrollment.selectStep"), t("enrollment.reviewStep")]}
          current={reviewing ? 1 : 0}
        />
        {!reviewing && (
          <DatePicker
            label={t("enrollment.effectiveOn")}
            required
            value={m.date}
            onChange={m.setDate}
          />
        )}
        {m.saved > 0 && <p role="status">{t("enrollment.savedAtomic", { count: m.saved })}</p>}
        {reviewing && m.preview.data ? (
          <>
            <p>{t("enrollment.previewHint")}</p>
            <ul className="ui-plain-list">
              {m.preview.data.rows.map((row) => (
                <RecordRow key={row.student_id} title={row.student_name ?? t("enrollment.student")}>
                  <p>
                    {row.current_class_name
                      ? t("enrollment.fromClass", { name: row.current_class_name })
                      : t("enrollment.noClass")}
                  </p>
                  <p>
                    {t("enrollment.toClass", {
                      name: row.target_class_name ?? t("enrollment.target"),
                    })}
                  </p>
                  {row.conflicts.length > 0 && (
                    <ul>
                      {row.conflicts.map((code) => (
                        <li key={code}>{t(`enrollment.conflict.${code}`)}</li>
                      ))}
                    </ul>
                  )}
                </RecordRow>
              ))}
            </ul>
            {!m.preview.data.confirmation_available && (
              <p role="alert">{t("enrollment.blocked")}</p>
            )}
            {m.assign.isError && (
              <ErrorState error={m.assign.error} onRetry={() => m.preview.mutate()} />
            )}
            <FormActions
              dirty
              onCancel={close}
              onBack={() => m.preview.reset()}
              disabled={!m.preview.data.confirmation_available || m.preview.isPending}
              pending={m.assign.isPending}
              submitLabel={t("enrollment.confirmAtomic")}
              onSubmit={() => m.assign.mutate()}
            />
          </>
        ) : !m.date ? (
          <p>{t("enrollment.chooseDate")}</p>
        ) : m.candidates.isPending || m.classes.isPending ? (
          <LoadingState />
        ) : m.candidates.isError || m.classes.isError ? (
          <ErrorState
            error={m.candidates.error ?? m.classes.error}
            onRetry={() => {
              void m.candidates.refetch();
              void m.classes.refetch();
            }}
          />
        ) : !m.availableClasses.length ? (
          <EmptyState title={t("enrollment.noClasses")} />
        ) : (
          <>
            <ValueGroup>
              <ValueText>{m.scope?.interval.label}</ValueText>
              <ValueText>
                {t("enrollment.available", { count: m.candidates.data.length })}
              </ValueText>
              <ValueText>{t("enrollment.selected", { count: m.selected.length })}</ValueText>
            </ValueGroup>
            <div className="ui-form-grid">
              <Select
                searchable
                label={t("enrollment.target")}
                value={m.target}
                onValueChange={m.setTarget}
              >
                <option value="">{t("enrollment.choose")}</option>
                {m.availableClasses.map((row) => (
                  <option key={String(row.id)} value={String(row.id)}>
                    {rowLabel(row)}
                  </option>
                ))}
              </Select>
            </div>
            <Input
              label={t("selection.search")}
              type="search"
              value={m.search}
              onChange={(event) => {
                m.setSearch(event.target.value);
                m.setOffset(0);
              }}
            />
            <Checkbox
              label={t("enrollment.selectFiltered", { count: ids.length })}
              checked={all}
              disabled={!ids.length || ids.length > 500}
              onChange={(event) =>
                m.setSelected((current) =>
                  event.target.checked
                    ? [...new Set([...current, ...ids])]
                    : current.filter((id) => !ids.includes(id)),
                )
              }
            />
            <DataTable
              label={t("enrollment.selectStep")}
              rows={page}
              getKey={(row) => row.id}
              columns={[
                {
                  key: "selected",
                  label: t("enrollment.selectStep"),
                  render: (row) => (
                    <Checkbox
                      checked={m.selected.includes(row.id)}
                      label={row.name}
                      onChange={(event) =>
                        m.setSelected((current) =>
                          event.target.checked
                            ? [...current, row.id]
                            : current.filter((id) => id !== row.id),
                        )
                      }
                    />
                  ),
                },
              ]}
            />
            <Pagination
              offset={offset}
              count={page.length}
              pending={m.preview.isPending}
              onChange={m.setOffset}
            />
            {m.preview.isError && <ErrorState error={m.preview.error} />}
            <FormActions
              onCancel={close}
              dirty={m.selected.length > 0}
              pending={m.preview.isPending}
              disabled={!m.target || !m.date || !m.selected.length || m.selected.length > 500}
              submitLabel={t("enrollment.reviewAtomic")}
              onSubmit={() => {
                m.setSaved(0);
                m.preview.mutate();
              }}
            />
          </>
        )}
      </div>
    </Dialog>
  );
}
