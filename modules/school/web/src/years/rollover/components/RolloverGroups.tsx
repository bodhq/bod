import type { YearRolloverModel } from "../hooks/useYearRollover";

import { DataTable, DetailSection, ErrorState, LoadingState, Pagination } from "@bod/core";
import { useState } from "react";

import { useRolloverGroups } from "../hooks/useRolloverGroups";

export function RolloverGroups({ model }: { model: YearRolloverModel }) {
  const { t } = model;
  const { rows, pending, error, retry } = useRolloverGroups(model);
  const [offset, setOffset] = useState(0);
  const visible = rows.slice(offset, offset + 10);
  return (
    <DetailSection title={t("rollover.groupCheck")}>
      <p>{t("rollover.groupHint")}</p>
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : pending ? (
        <LoadingState layout="inline" />
      ) : (
        <>
          <DataTable
            label={t("rollover.groupCheck")}
            rows={visible}
            getKey={(row) => `${row.source_group_id}:${row.target_group_id}`}
            columns={[
              { key: "source", label: t("rollover.groupSource"), render: (row) => row.source },
              {
                key: "target",
                label: t("rollover.groupTarget"),
                render: (row) => row.target_group_name,
              },
              {
                key: "classes",
                label: t("rollover.expectedClasses"),
                render: (row) => row.classes,
              },
            ]}
          />
          {rows.length > 10 && (
            <Pagination
              offset={offset}
              count={visible.length}
              total={rows.length}
              pageSize={10}
              onChange={setOffset}
            />
          )}
        </>
      )}
    </DetailSection>
  );
}
