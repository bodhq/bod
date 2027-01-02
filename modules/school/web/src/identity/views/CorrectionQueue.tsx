import type { CorrectionRead } from "@bod/api-client";

import {
  Button,
  EmptyState,
  ErrorState,
  FormGrid,
  LoadingState,
  LoadMore,
  Panel,
  PanelHeader,
  RecordRow,
  Select,
  usePagedRows,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { registryQueries } from "../../registry/api";
import { type QueueFilter, records } from "../api";
import { isOpen, RequestSummary } from "../components/RecordFields";
import { VerifyRecord } from "./VerifyRecord";

const statuses = [
  "submitted",
  "needs_information",
  "approved",
  "rejected",
  "withdrawn",
  "expired",
] as const;

// pro pozadavky na opravu, jednotlive udaje over v detailu.
export function CorrectionQueue({ student }: { student?: string }) {
  const { t } = useTranslation("school");
  const can = usePermissions();

  const [filters, set] = useState<QueueFilter>({ status: student ? undefined : "submitted" });
  const [selected, open] = useState("");
  const query = usePagedRows(
    (offset) => records.queue({ ...filters, student_id: student }, offset),
    20,
  );
  const directory = useQuery({
    ...registryQueries.students(true),
    enabled: can("registry.manage") && !student && !!query.data?.length,
  });
  const current = useQuery(registryQueries.student(can("registry.manage") ? (student ?? "") : ""));
  const byId = new Map(
    (can("registry.manage") ? directory.data : undefined)?.map((row) => [row.id, row]),
  );
  const name = (item: CorrectionRead) => {
    const row = current.data?.id === item.student_id ? current.data : byId.get(item.student_id);
    return row
      ? [row.first_name, row.last_name, row.record_code].filter(Boolean).join(" ")
      : t("correction.reference", { id: item.student_id.slice(0, 8) });
  };
  const active = query.data?.find((row) => row.id === selected && isOpen(row));
  const overlay = active && !query.isError && (
    <VerifyRecord
      key={active.revision}
      name={name(active)}
      student={active.student_id}
      item={active}
      field={active.field}
      close={() => open("")}
    />
  );
  return (
    <Panel stack>
      {overlay}
      <PanelHeader
        variant={student ? "section" : "page"}
        title={t("correction.queue")}
        description={t("correction.queueHint")}
      />
      <FormGrid layout="filters">
        <Select
          aria-label={t("correction.status")}
          value={filters.status ?? ""}
          onValueChange={(value) => {
            set({ ...filters, status: statuses.find((s) => s === value) });
          }}
        >
          <option value="">{t("correction.allStatuses")}</option>
          {statuses.map((s) => (
            <option key={s} value={s}>
              {t(`correction.status.${s}`)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t("correction.field")}
          value={filters.field ?? ""}
          onValueChange={(value) => {
            set({
              ...filters,
              field: value === "national_id" || value === "legal_name" ? value : undefined,
            });
          }}
        >
          <option value="">{t("correction.allFields")}</option>
          <option value="national_id">{t("identity.number")}</option>
          <option value="legal_name">{t("correction.legal_name")}</option>
        </Select>
      </FormGrid>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !query.data ? (
        <LoadingState />
      ) : (
        <>
          {query.data.length === 0 ? (
            <EmptyState title={t("correction.empty")} />
          ) : (
            <ul className="ui-plain-list">
              {query.data.map((item) => (
                <RecordRow
                  key={item.id}
                  title={name(item)}
                  actions={
                    isOpen(item) && (
                      <Button variant="secondary" onClick={() => open(item.id)}>
                        {t("correction.review")}
                      </Button>
                    )
                  }
                >
                  <strong>{t(`correction.${item.field}`)}</strong>
                  <RequestSummary item={item} />
                  {isOpen(item) && !item.authority_valid && (
                    <p>{t("correction.reason.authority_changed")}</p>
                  )}
                </RecordRow>
              ))}
            </ul>
          )}
          <LoadMore {...query.continuation} />
        </>
      )}
    </Panel>
  );
}
