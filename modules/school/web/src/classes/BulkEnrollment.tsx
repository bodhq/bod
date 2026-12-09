import {
  Button,
  Checkbox,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  Pagination,
  rowLabel,
  Select,
  useConfirm,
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
  if (!can("users.manage") || !can("school.manage")) return null;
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
  const confirm = useConfirm();
  const pending = m.accounts.isPending || m.enrollments.isPending || m.classes.isPending;
  const error = m.accounts.error ?? m.enrollments.error ?? m.classes.error;
  const close = () => {
    if (m.assign.isPending) return;
    if (!m.selected.length) return onClose();
    confirm({
      title: t("enrollment.discardTitle"),
      description: t("enrollment.discardHint"),
      confirmLabel: t("enrollment.discard"),
      destructive: true,
      onConfirm: onClose,
    });
  };
  const offset = Math.min(m.offset, Math.max(0, Math.floor((m.visible.length - 1) / 50) * 50));
  const visibleIds = m.visible.map((user) => user.id),
    all = !!visibleIds.length && visibleIds.every((id) => m.selected.includes(id));
  return (
    <Dialog
      open
      title={t("enrollment.title")}
      description={t("enrollment.hint")}
      onClose={close}
      busy={m.assign.isPending}
      size="wide"
    >
      <div className="ui-stack">
        {pending ? (
          <LoadingState>{t("enrollment.loading")}</LoadingState>
        ) : error ? (
          <ErrorState
            error={error}
            onRetry={() => {
              void m.accounts.refetch();
              void m.enrollments.refetch();
              void m.classes.refetch();
            }}
          />
        ) : !m.availableClasses.length ? (
          <EmptyState title={t("enrollment.noClasses")} />
        ) : (
          <>
            <ValueGroup>
              <ValueText>{m.scope?.interval.label}</ValueText>
              <ValueText>{t("enrollment.available", { count: m.candidates.length })}</ValueText>
              <ValueText>{t("enrollment.selected", { count: m.selected.length })}</ValueText>
            </ValueGroup>
            <Select
              label={t("enrollment.target")}
              value={m.target}
              onValueChange={m.setTarget}
              disabled={m.assign.isPending}
            >
              <option value="">{t("enrollment.choose")}</option>
              {m.availableClasses.map((row) => (
                <option key={String(row.id)} value={String(row.id)}>
                  {rowLabel(row)}
                </option>
              ))}
            </Select>
            <Input
              type="search"
              label={t("selection.search")}
              value={m.search}
              onChange={(event) => {
                m.setSearch(event.target.value);
                m.setOffset(0);
              }}
              disabled={m.assign.isPending}
            />
            <Checkbox
              label={t("enrollment.selectFiltered", { count: visibleIds.length })}
              checked={all}
              disabled={!visibleIds.length || m.assign.isPending}
              onChange={(event) =>
                m.setSelected((previous) =>
                  event.target.checked
                    ? [...new Set([...previous, ...visibleIds])]
                    : previous.filter((id) => !visibleIds.includes(id)),
                )
              }
            />
            {!!m.selected.length && (
              <Button
                variant="secondary"
                disabled={m.assign.isPending}
                onClick={() => m.setSelected([])}
              >
                {t("enrollment.clear")}
              </Button>
            )}
            {m.selected.some((id) => !visibleIds.includes(id)) && (
              <p>
                {t("enrollment.outside", {
                  count: m.selected.filter((id) => !visibleIds.includes(id)).length,
                })}
              </p>
            )}
            {!m.visible.length ? (
              <EmptyState title={t(m.search ? "enrollment.noMatch" : "enrollment.empty")} />
            ) : (
              <DataTable
                label={t("enrollment.students")}
                rows={m.visible.slice(offset, offset + 50)}
                getKey={(user) => user.id}
                columns={[
                  {
                    key: "name",
                    label: t("enrollment.student"),
                    render: (user) => (
                      <Checkbox
                        checked={m.selected.includes(user.id)}
                        label={rowLabel(user)}
                        disabled={m.assign.isPending}
                        onChange={(event) =>
                          m.setSelected((previous) =>
                            event.target.checked
                              ? [...previous, user.id]
                              : previous.filter((id) => id !== user.id),
                          )
                        }
                      />
                    ),
                  },
                  {
                    key: "username",
                    label: t("enrollment.username"),
                    render: (user) => <ValueText>{user.username}</ValueText>,
                  },
                ]}
              />
            )}
            <Pagination
              label={t("enrollment.pages")}
              offset={offset}
              count={m.visible.slice(offset, offset + 50).length}
              total={m.visible.length}
              pending={m.assign.isPending}
              onChange={m.setOffset}
            />
          </>
        )}
        {!!m.saved && <p role="status">{t("enrollment.saved", { count: m.saved })}</p>}
        {m.assign.isPending && (
          <p role="status">
            {t("enrollment.progress", { count: m.saved, remaining: m.selected.length })}
          </p>
        )}
        {m.assign.isError && (
          <ErrorState
            error={m.assign.error}
            title={t(m.saved ? "enrollment.partial" : "enrollment.failed")}
          />
        )}
        <FormActions
          onCancel={close}
          cancelLabel={m.selected.length ? undefined : t("enrollment.close")}
          dirty={!!m.selected.length}
          pending={m.assign.isPending}
          disabled={pending || !!error || !m.target || !m.selected.length}
          onSubmit={() => m.assign.mutate()}
          submitLabel={t("enrollment.assign", { count: m.selected.length })}
        />
      </div>
    </Dialog>
  );
}
