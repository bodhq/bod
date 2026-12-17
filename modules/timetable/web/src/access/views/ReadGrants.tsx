import {
  addDays,
  Button,
  CommandForm,
  DateRangePicker,
  DateText,
  DateTimePicker,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Pagination,
  RecordPicker,
  RecordRow,
  schoolInstant,
  today,
  useConfirm,
  usePermissions,
  useRecordOptions,
  useReferenceNames,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";

import { useReadGrantActions, useReadGrants } from "../api";
export function ReadGrantsButton() {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  const [create, setCreate] = useState(false);
  return (
    <>
      <NavigationButton size="default" aria-label={t("access.title")} onClick={() => setOpen(true)}>
        <ShieldCheck size={18} />
        {t("access.title")}
      </NavigationButton>
      {open && !create && (
        <ReadGrants
          canManage={can("timetable.edit")}
          onClose={() => setOpen(false)}
          onCreate={() => setCreate(true)}
        />
      )}{" "}
      {open && create && <GrantForm onClose={() => setCreate(false)} />}
    </>
  );
}
function ReadGrants({
  canManage,
  onClose,
  onCreate,
}: {
  canManage: boolean;
  onClose: () => void;
  onCreate: () => void;
}) {
  const { t } = useTranslation("timetable");
  const list = useReadGrants();
  const names = useReferenceNames(["users", "teaching_groups"]);
  const command = useReadGrantActions();
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  return (
    <Dialog
      open
      size="wide"
      title={t("access.title")}
      description={t("access.hint")}
      onClose={onClose}
      busy={command.isPending}
      showCancel
    >
      <div className="ui-stack">
        {canManage && (
          <div className="page-actions">
            <Button onClick={onCreate}>{t("access.create")}</Button>
          </div>
        )}
        {list.isPending ? (
          <LoadingState />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : !list.data?.length ? (
          <EmptyState title={t("access.empty")} />
        ) : (
          <ul className="ui-plain-list">
            {list.data.map((row) => (
              <RecordRow
                key={row.id}
                title={names.teaching_groups?.[row.group_id] ?? t("access.group")}
                actions={
                  canManage &&
                  !row.revoked_at && (
                    <Button
                      variant="secondary"
                      tone="danger"
                      disabled={command.isPending}
                      onClick={() =>
                        confirm({
                          title: t("access.revoke"),
                          description: t("access.revokeHint"),
                          confirmLabel: t("access.revoke"),
                          destructive: true,
                          onConfirm: () => command.revoke(row).then(() => refresh()),
                        })
                      }
                    >
                      {t("access.revoke")}
                    </Button>
                  )
                }
              >
                {names.users?.[row.user_id] && <p>{names.users[row.user_id]}</p>}
                <p>
                  {t("access.visibleDates")} <DateText value={row.valid_from} />
                  {" – "}
                  <DateText value={addDays(row.valid_to, -1)} />
                </p>
                <p>
                  {t("access.validity")} <DateText value={row.starts_at} includeTime />
                  {" – "}
                  <DateText value={row.ends_at} includeTime />
                </p>
                {row.revoked_at && <p>{t("access.revoked")}</p>}
              </RecordRow>
            ))}
          </ul>
        )}
        <Pagination
          offset={list.offset}
          count={list.data?.length ?? 0}
          pending={list.isFetching}
          onChange={list.setOffset}
        />
        {command.isError && <ErrorState error={command.error} />}
      </div>
    </Dialog>
  );
}
function GrantForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const command = useReadGrantActions();
  const refresh = useWorkspaceRefresh();
  const accounts = useRecordOptions("users");
  const [v, set] = useState({
    person: "",
    group: "",
    from: today(),
    to: today(),
    starts: `${today()}T08:00`,
    ends: `${today()}T18:00`,
  });
  const instant = (value: string) => {
    try {
      return schoolInstant(value);
    } catch {
      return null;
    }
  };
  const start = instant(v.starts),
    end = instant(v.ends);
  return (
    <CommandForm
      title={t("access.create")}
      presentation="dialog"
      values={v}
      onClose={onClose}
      onSaved={() => {
        void refresh();
        onClose();
      }}
      disabled={
        !v.person || !v.group || !v.from || !v.to || v.from > v.to || !start || !end || start >= end
      }
      onSubmit={() =>
        command.create({
          user_id: v.person,
          group_id: v.group,
          valid_from: v.from,
          valid_to: addDays(v.to, 1),
          starts_at: schoolInstant(v.starts),
          ends_at: schoolInstant(v.ends),
        })
      }
    >
      {!accounts.allowed ? (
        <p>{t("access.directoryUnavailable")}</p>
      ) : (
        <RecordPicker
          label={t("access.person")}
          resource="users"
          multiple={false}
          value={[v.person].filter(Boolean)}
          onChange={(ids) => set({ ...v, person: ids[0] ?? "" })}
        />
      )}
      <RecordPicker
        label={t("access.group")}
        resource="teaching_groups"
        multiple={false}
        value={[v.group].filter(Boolean)}
        onChange={(ids) => set({ ...v, group: ids[0] ?? "" })}
      />
      <DateRangePicker
        label={t("access.visibleDates")}
        value={{ from: v.from, to: v.to }}
        onChange={(value) => set({ ...v, ...value })}
      />
      <div className="ui-form-grid">
        <DateTimePicker
          label={t("access.starts")}
          value={v.starts}
          required
          onChange={(starts) => set({ ...v, starts })}
        />
        <DateTimePicker
          label={t("access.ends")}
          value={v.ends}
          required
          onChange={(ends) => set({ ...v, ends })}
        />
      </div>
      <p>{t("access.hint")}</p>
    </CommandForm>
  );
}
