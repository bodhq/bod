import type { Row } from "@bod/core";
import type { ReactNode } from "react";

import {
  Badge,
  ErrorState,
  RecordRow,
  recordQueries,
  Skeleton,
  useRecordCatalog,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { BellDay } from "./BellDay";

export function BellSchedules({
  rows,
  menu,
  open,
}: {
  rows: Row[];
  menu: (row: Row) => ReactNode;
  open: (row: Row) => void;
}) {
  const { getResource } = useRecordCatalog();
  const query = useQuery(recordQueries.all(getResource("time_slots")));
  const groups = Map.groupBy(query.data ?? [], (slot) => slot.time_grid_id);
  return (
    <>
      {query.isError && <ErrorState error={query.error} onRetry={query.refetch} />}
      <ul className="ui-plain-list">
        {rows.map((row) => (
          <BellScheduleRow
            key={String(row.id)}
            row={row}
            open={open}
            menu={menu(row)}
            pending={query.isPending}
            slots={
              query.isSuccess
                ? (groups.get(row.id) ?? []).sort((a, b) => Number(a.position) - Number(b.position))
                : undefined
            }
          />
        ))}
      </ul>
    </>
  );
}

// seznam shrnuje den, casova osa patri do detailu otevreneho zvoneni.
export function BellScheduleRow({
  row,
  open,
  menu,
  pending,
  slots,
}: {
  row: Row;
  open: (row: Row) => void;
  menu: ReactNode;
  pending?: boolean;
  slots?: Row[];
}) {
  const { t } = useTranslation("timetable");
  const { t: coreT } = useTranslation("core");
  return (
    <RecordRow
      title={String(row.name)}
      open={{ label: coreT("copy.open"), onClick: () => open(row) }}
      badge={row.frozen_at ? <Badge kind="locked">{t("copy.locked2")}</Badge> : undefined}
      menu={menu}
      metadata={
        pending ? (
          <Skeleton variant="value" />
        ) : slots ? (
          <BellDay compact slots={slots} />
        ) : undefined
      }
    >
      {row.description ? <p>{String(row.description)}</p> : null}
    </RecordRow>
  );
}
