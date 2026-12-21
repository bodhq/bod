import {
  Button,
  DateText,
  ErrorState,
  LoadingState,
  LoadMore,
  RecordRow,
  usePagedRows,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { importPageSize, studentImportApi } from "../api";
import { useImportExpiry } from "../hooks/useImportExpiry";
import { useRevokePreview } from "../hooks/useRevokePreview";
import { ImportChanges } from "./ImportChanges";
export function RecentImports() {
  const { t } = useTranslation("school");
  const [open, toggle] = useState(false);
  const [id, select] = useState("");

  const query = usePagedRows(
    (offset) => ({
      queryKey: [...workspaceKey, "recent-imports", offset],
      enabled: open,
      gcTime: 0,
      queryFn: ({ signal }) => studentImportApi.recent(offset, signal),
    }),
    importPageSize,
  );
  const plan = useQuery({
    queryKey: [...workspaceKey, "import-summary", id],
    enabled: open && !!id,
    gcTime: 0,
    queryFn: ({ signal }) => studentImportApi.state(id, signal),
  });
  const hasExpired = useImportExpiry(open ? (query.data ?? []) : []);
  const revoke = useRevokePreview(
    open && plan.isSuccess && !plan.isFetching && !hasExpired(plan.data) ? plan.data : null,
  );
  function statusLabel(status: string) {
    switch (status) {
      case "revoked":
        return t("import.revoked");
      case "completed":
        return t("import.doneTitle");
      case "preview":
        return t("import.draft");
      default:
        return t("import.past");
    }
  }
  return (
    <div className="ui-stack">
      <div>
        <Button
          type="button"
          variant="secondary"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          {t("import.recent")}
        </Button>
      </div>
      {open &&
        (query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : !query.data ? (
          <LoadingState />
        ) : (
          <>
            {!query.data.length && <p>{t("people.none")}</p>}
            <ul className="ui-plain-list">
              {query.data.map((item) => (
                <RecordRow
                  key={item.id}
                  title={<DateText value={item.created_at} includeTime />}
                  actions={
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      aria-expanded={item.id === id}
                      onClick={() => select(item.id === id ? "" : item.id)}
                    >
                      {t("import.summary")}
                    </Button>
                  }
                >
                  {statusLabel(
                    item.status === "preview" && hasExpired(item)
                      ? "expired"
                      : item.id === id && plan.data?.status && item.status === "preview"
                        ? plan.data.status
                        : item.status,
                  )}
                  {item.id === id &&
                    (plan.isError ? (
                      <ErrorState error={plan.error} onRetry={plan.refetch} />
                    ) : !plan.data ? (
                      <LoadingState layout="inline" />
                    ) : (
                      <>
                        <p>
                          {t("import.historyCount", {
                            count: plan.data.total_rows,
                            issues:
                              plan.data.issues.length + (plan.data.validation_issues?.length ?? 0),
                          })}
                        </p>
                        {plan.data.status === "preview" &&
                          item.status === "preview" &&
                          !hasExpired(item) && (
                            <DateText
                              value={item.expires_at}
                              includeTime
                              label={t("import.expires")}
                            />
                          )}
                        {revoke && item.status === "preview" && !hasExpired(item) && (
                          <div>
                            <Button type="button" variant="secondary" size="sm" onClick={revoke}>
                              {t("import.revoke")}
                            </Button>
                          </div>
                        )}
                        <ImportChanges plan={plan.data} />
                      </>
                    ))}
                </RecordRow>
              ))}
            </ul>
            <LoadMore {...query.continuation} />
          </>
        ))}
    </div>
  );
}
