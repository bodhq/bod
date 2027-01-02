import type { Row } from "@bod/core";

import {
  Button,
  CommandDialog,
  DetailSection,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  localInstant,
  Panel,
  PanelHeader,
  PanelToolbar,
  patchRow,
  RecordDialog,
  RowActions,
  recordQueries,
  request,
  schoolInstant,
  searchText,
  Textarea,
  useConfirm,
  useRecordCatalog,
  useReferenceNames,
  useRemoveRecord,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { CalendarOff, Users } from "lucide-react";
import { useState } from "react";

import { currentPeriod, RoomPeriod } from "../../availability/components/RoomPeriod";

export function RoomAssignments({ room, groups = false }: { room: Row; groups?: boolean }) {
  const { t } = useTranslation("rooms");
  const { getResource } = useRecordCatalog();
  const resource = getResource(groups ? "group_home_rooms" : "room_unavailability");
  const names = useReferenceNames(groups ? ["teaching_groups"] : []);
  const [search, setSearch] = useState("");
  const refresh = useWorkspaceRefresh();
  const removeRecord = useRemoveRecord();
  const confirm = useConfirm();
  const [editor, setEditor] = useState<{ row?: Row } | null>(null);
  const query = useQuery(recordQueries.all(resource));
  const entries = (query.data ?? []).filter((row) => row.room_id === room.id);
  const label = (row: Row) =>
    groups
      ? (names.teaching_groups?.[String(row.group_id)] ?? t("check.unknownGroup"))
      : String(row.reason || dateLabel(String(row.starts_at), true));
  const rows = entries.filter((row) =>
    searchText(
      groups
        ? label(row)
        : [
            label(row),
            dateLabel(String(row.starts_at), true),
            dateLabel(String(row.ends_at), true),
          ].join(" "),
    ).includes(searchText(search)),
  );
  const now = Date.now();
  const future = groups
    ? []
    : rows
        .filter((row) => Date.parse(String(row.ends_at)) >= now)
        .sort((a, b) => Date.parse(String(a.starts_at)) - Date.parse(String(b.starts_at)));
  const past = groups
    ? []
    : rows
        .filter((row) => Date.parse(String(row.ends_at)) < now)
        .sort((a, b) => Date.parse(String(b.ends_at)) - Date.parse(String(a.ends_at)));
  const create = t(groups ? "detail.addGroup" : "check.add");
  const remove = t(groups ? "check.unlink" : "room.remove");
  const removeEntry = (row: Row) =>
    confirm({
      title: remove,
      description: t("campus.remove", { name: label(row) }),
      confirmLabel: remove,
      destructive: true,
      feedback: "removed",
      onConfirm: async () => {
        await removeRecord(resource, row);
      },
    });
  const add = (
    <Button variant={groups ? "primary" : "secondary"} onClick={() => setEditor({})}>
      {create}
    </Button>
  );
  function list(items: Row[]) {
    return (
      <ul className="room-events">
        {items.map((row) => (
          <li key={String(row.id ?? row.group_id)}>
            <div>
              {groups || row.reason ? <strong>{label(row)}</strong> : null}
              {!groups && (
                <p>
                  {t("finder.period", {
                    from: dateLabel(String(row.starts_at), true),
                    to: dateLabel(String(row.ends_at), true),
                  })}
                </p>
              )}
            </div>
            {groups ? (
              <Button variant="secondary" tone="danger" onClick={() => removeEntry(row)}>
                {remove}
              </Button>
            ) : (
              <RowActions
                label={label(row)}
                primary={{ label: t("check.edit"), onClick: () => setEditor({ row }) }}
                actions={[{ label: remove, tone: "danger", onClick: () => removeEntry(row) }]}
              />
            )}
          </li>
        ))}
      </ul>
    );
  }
  const closeEditor = () => setEditor(null);
  const save = async (values: Row) => {
    if (editor?.row) await patchRow(resource, editor.row, values);
    else
      await request("POST", resource.path, {
        body: resource.parseCreate({ ...values, room_id: room.id }),
      });
    await refresh();
    setSearch("");
  };
  const searchLabel = t(groups ? "check.search" : "check.searchBlock");
  return (
    <Panel stack>
      <PanelHeader
        icon={groups ? <Users aria-hidden="true" /> : <CalendarOff aria-hidden="true" />}
        title={t(groups ? "detail.groups" : "check.blocks")}
      />
      <PanelToolbar>{entries.length ? add : undefined}</PanelToolbar>
      {query.isLoading ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !entries.length ? (
        <EmptyState
          title={t(groups ? "check.noGroups" : "copy.thisRoomHasNoAvailabilityRestrictions")}
          action={add}
        />
      ) : (
        <>
          <Input
            type="search"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {!rows.length ? (
            <EmptyState title={t("check.none")} />
          ) : groups ? (
            list(rows)
          ) : (
            <>
              {!!future.length && (
                <DetailSection title={t("check.upcoming")}>{list(future)}</DetailSection>
              )}
              {!!past.length && <DetailSection title={t("check.past")}>{list(past)}</DetailSection>}
            </>
          )}
        </>
      )}
      {editor &&
        (groups ? (
          <RecordDialog
            title={create}
            initial={{}}
            editing={false}
            fields={resource.fields.filter((field) => field.name === "group_id")}
            onSave={async (values) => {
              await save(values);
              closeEditor();
            }}
            onClose={closeEditor}
          />
        ) : (
          <ClosureEditor row={editor.row} onSave={save} onClose={closeEditor} />
        ))}
    </Panel>
  );
}

function ClosureEditor({
  row,
  onClose,
  onSave,
}: {
  row?: Row;
  onClose: () => void;
  onSave: (values: Row) => Promise<void>;
}) {
  const { t } = useTranslation("rooms");
  const [period, setPeriod] = useState(() =>
    row
      ? { starts: localInstant(String(row.starts_at)), ends: localInstant(String(row.ends_at)) }
      : currentPeriod(),
  );
  const [reason, setReason] = useState(String(row?.reason ?? ""));
  return (
    <CommandDialog
      title={t(row ? "check.edit" : "check.add")}
      values={{ period, reason }}
      disabled={!period.starts || !period.ends}
      onClose={onClose}
      onSubmit={async () => {
        const starts_at = schoolInstant(period.starts),
          ends_at = schoolInstant(period.ends);
        if (starts_at >= ends_at) throw new Error(t("check.invalid"));
        await onSave({ starts_at, ends_at, reason: reason.trim() || null });
      }}
    >
      <RoomPeriod value={period} onChange={setPeriod} />
      <Textarea
        label={t("copy.reason")}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </CommandDialog>
  );
}
