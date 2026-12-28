import {
  AsyncList,
  addDays,
  Badge,
  Button,
  CommandForm,
  DataTable,
  DateRangePicker,
  DateText,
  DetailList,
  Dialog,
  dateLabel,
  EmptyState,
  FormGrid,
  LoadMore,
  MoreRows,
  NavigationButton,
  Panel,
  PanelHeader,
  queryContent,
  RecordPicker,
  RecordRow,
  Stack,
  TextContent,
  today,
  usePermissions,
  useRecordScope,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { type Snapshot, useCreateSnapshot, useSnapshots } from "../api";

export function SnapshotsView() {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
  const scope = useRecordScope();
  return !can("school.manage") ? (
    <Panel>
      <EmptyState title={t("administration.directoryAccess")} />
    </Panel>
  ) : (
    <SnapshotList key={String(scope?.defaults.school_year_id ?? "")} />
  );
}

function SnapshotList() {
  const { t } = useTranslation("classbook");
  const scope = useRecordScope();
  const [group, setGroup] = useState("");

  const query = useSnapshots(group);
  const [create, setCreate] = useState(false);
  const [selected, setSelected] = useState<Snapshot | null>(null);
  return (
    <Panel stack>
      <PanelHeader
        variant="page"
        title={t("snapshots.title")}
        description={t("snapshots.hint")}
        actions={
          <Button disabled={!group} onClick={() => setCreate(true)}>
            {t("snapshots.create")}
          </Button>
        }
      />
      <FormGrid layout="filters">
        <RecordPicker
          resource="teaching_groups"
          label={t("snapshots.group")}
          value={[group].filter(Boolean)}
          filter={(row) => row.school_year_id === scope?.defaults.school_year_id}
          onChange={(ids) => {
            setGroup(ids[0] ?? "");
          }}
        />
      </FormGrid>
      {!group ? (
        <EmptyState title={t("snapshots.choose")} />
      ) : (
        <>
          <AsyncList
            state={queryContent(query)}
            onRetry={() => query.refetch()}
            label={t("snapshots.title")}
            empty={<EmptyState title={t("snapshots.empty")} />}
            getKey={(row) => row.id}
            className="ui-plain-list"
          >
            {(item) =>
              item.status === "loading" ? (
                <RecordRow pending />
              ) : (
                <RecordRow
                  title={t("snapshots.periodLabel", {
                    from: dateLabel(item.data.date_from),
                    to: dateLabel(addDays(item.data.date_to, -1)),
                  })}
                  actions={
                    <NavigationButton size="default" onClick={() => setSelected(item.data)}>
                      {t("snapshots.open")}
                    </NavigationButton>
                  }
                >
                  <DetailList
                    items={[
                      {
                        key: "created",
                        label: t("snapshots.created"),
                        value: <DateText value={item.data.created_at} includeTime />,
                      },
                      {
                        key: "count",
                        label: t("snapshots.entries"),
                        value: String(item.data.entries.length),
                      },
                    ]}
                  />
                </RecordRow>
              )
            }
          </AsyncList>
          <LoadMore {...query.continuation} />
        </>
      )}
      {create && (
        <SnapshotForm
          group={group}
          onClose={() => setCreate(false)}
          onSaved={(snapshot) => {
            setCreate(false);

            setSelected(snapshot);
          }}
        />
      )}
      {selected && <SnapshotDetails snapshot={selected} onClose={() => setSelected(null)} />}
    </Panel>
  );
}

function SnapshotForm({
  group,
  onClose,
  onSaved,
}: {
  group: string;
  onClose: () => void;
  onSaved: (row: Snapshot) => void;
}) {
  const { t } = useTranslation("classbook");
  const scope = useRecordScope();
  const create = useCreateSnapshot();
  const [range, setRange] = useState(() => {
    const from = scope?.interval.start ?? today();
    const end = scope?.interval.end ?? today();
    return { from, to: today() < from ? from : today() > end ? end : today() };
  });
  const valid =
    !!range.from &&
    !!range.to &&
    range.from <= range.to &&
    range.from >= (scope?.interval.start ?? "") &&
    range.to <= (scope?.interval.end ?? "9999-12-31") &&
    addDays(range.to, 1) <= addDays(range.from, 366);
  return (
    <CommandForm
      presentation="dialog"
      title={t("snapshots.create")}
      values={range}
      onClose={onClose}
      onSaved={(result) => onSaved(result as Snapshot)}
      disabled={!valid}
      submitLabel={t("snapshots.save")}
      onSubmit={() =>
        create({ group_id: group, date_from: range.from, date_to: addDays(range.to, 1) })
      }
    >
      <p>{t("snapshots.hint")}</p>
      <DateRangePicker label={t("snapshots.period")} value={range} onChange={setRange} presets />
      <p>{t("snapshots.limit")}</p>
    </CommandForm>
  );
}

function SnapshotDetails({ snapshot, onClose }: { snapshot: Snapshot; onClose: () => void }) {
  const { t } = useTranslation("classbook");

  const names = useReferenceNames(["teaching_groups", "users"]);
  const [offset, setOffset] = useState(0);
  return (
    <Dialog open size="wide" title={t("snapshots.detailTitle")} onClose={onClose} showCancel>
      <Stack>
        <p>{t("snapshots.hint")}</p>
        <DetailList
          items={[
            {
              key: "group",
              label: t("snapshots.group"),
              value: names.teaching_groups?.[snapshot.group_id] ?? t("snapshots.groupUnavailable"),
            },
            {
              key: "period",
              label: t("snapshots.period"),
              value: t("snapshots.periodLabel", {
                from: dateLabel(snapshot.date_from),
                to: dateLabel(addDays(snapshot.date_to, -1)),
              }),
            },
            {
              key: "created",
              label: t("snapshots.created"),
              value: <DateText value={snapshot.created_at} includeTime />,
            },
            { key: "count", label: t("snapshots.entries"), value: String(snapshot.entries.length) },
          ]}
        />
        <DataTable
          label={t("snapshots.entries")}
          rows={snapshot.entries.slice(0, offset + 20)}
          getKey={(row) => row.id}
          columns={[
            {
              key: "time",
              label: t("snapshots.time"),
              render: (row) => <DateText value={row.starts_at} includeTime />,
            },
            {
              key: "topic",
              label: t("snapshots.topic"),
              render: (row) => <TextContent>{row.topic || t("snapshots.noTopic")}</TextContent>,
            },
            {
              key: "signer",
              label: t("snapshots.signedBy"),
              render: (row) =>
                row.signed_by
                  ? (names.users?.[row.signed_by] ?? t("delegations.personUnavailable"))
                  : t("snapshots.notSigned"),
            },
            {
              key: "status",
              label: t("delegations.status"),
              render: (row) => (
                <Badge kind="status" variant="plain">
                  {t(row.status === "signed" ? "snapshots.signed" : "snapshots.draft")}
                </Badge>
              ),
            },
          ]}
        />
        <MoreRows
          offset={offset}
          pageSize={20}
          total={snapshot.entries.length}
          onChange={setOffset}
        />
      </Stack>
    </Dialog>
  );
}
