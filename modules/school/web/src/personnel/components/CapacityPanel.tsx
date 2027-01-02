import type { WorkplaceRead } from "@bod/api-client";

import {
  DataTable,
  DatePicker,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  rowLabel,
  today,
  usePermissions,
  useRecordOptions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { peopleQueries } from "../../people/api";
import { personnelQueries } from "../api";

export function CapacityPanel({
  organizationId,
  workplaces,
}: {
  organizationId: string;
  workplaces: WorkplaceRead[];
}) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const [asOf, setAsOf] = useState(() => today());
  const query = useQuery(
    personnelQueries.teachingCapacity(organizationId, asOf, can("personnel.planning")),
  );
  const directory = useQuery({
    ...peopleQueries.directory({ purpose: "people" }),
    enabled: can("people.manage"),
  });
  const accounts = useRecordOptions("users", "person_id");

  const personNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const person of directory.data ?? []) {
      names.set(
        person.person_id,
        `${person.last_name ?? ""} ${person.first_name ?? ""}`.trim() || person.record_code,
      );
    }
    for (const account of accounts.rows) {
      const id = String(account.id);
      if (!names.has(id)) names.set(id, rowLabel(account));
    }
    return names;
  }, [directory.data, accounts.rows]);

  const workplaceNames = useMemo(
    () => new Map(workplaces.map((item) => [item.id, `${item.code} ${item.name}`])),
    [workplaces],
  );

  const rows = query.data ?? [];
  const totalPeriods = rows.reduce((sum, row) => sum + row.teaching_periods, 0);

  return (
    <Panel stack>
      <PanelHeader
        title={t("personnel.capacity.title")}
        description={t("personnel.capacity.hint")}
      />
      <PanelToolbar align="end">
        <DatePicker required label={t("personnel.capacity.asOf")} value={asOf} onChange={setAsOf} />
      </PanelToolbar>
      {!organizationId ? (
        <EmptyState title={t("personnel.needOrganization")} />
      ) : query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("personnel.capacity.empty")} />
      ) : (
        <>
          <DetailList
            layout="metrics"
            items={[
              {
                key: "records",
                label: t("personnel.capacity.activeRecords"),
                value: String(rows.length),
              },
              {
                key: "total",
                label: t("personnel.capacity.totalPeriods"),
                value: String(totalPeriods),
              },
            ]}
          />
          <DataTable
            label={t("personnel.capacity.title")}
            rows={rows}
            getKey={(row) => `${row.person_id}:${row.workplace_id}:${row.valid_from}`}
            columns={[
              {
                key: "person",
                label: t("admin.person"),
                render: (row) => personNames.get(row.person_id) ?? row.person_id,
              },
              {
                key: "workplace",
                label: t("personnel.employments.workplace"),
                render: (row) => workplaceNames.get(row.workplace_id) ?? row.workplace_id,
              },
              {
                key: "periods",
                label: t("personnel.employments.teachingPeriods"),
                numeric: true,
                render: (row) => String(row.teaching_periods),
              },
              {
                key: "validity",
                label: t("admin.period"),
                render: (row) => (
                  <>
                    <DateText value={row.valid_from} />
                    {" – "}
                    {row.valid_to ? (
                      <DateText value={row.valid_to} />
                    ) : (
                      t("personnel.employments.openEnded")
                    )}
                  </>
                ),
              },
            ]}
          />
        </>
      )}
    </Panel>
  );
}
