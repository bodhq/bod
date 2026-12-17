import {
  Button,
  DateText,
  ErrorState,
  LoadingState,
  Pagination,
  RecordRow,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { importPageSize, studentImportApi } from "../api";
import { ImportChanges } from "./ImportChanges";
export function RecentImports() {
  const { t } = useTranslation("school");
  const [open, toggle] = useState(false);
  const [id, select] = useState("");
  const [offset, page] = useState(0);
  const query = useQuery({
    queryKey: [...workspaceKey, "recent-imports", offset],
    enabled: open,
    gcTime: 0,
    queryFn: ({ signal }) => studentImportApi.recent(offset, signal),
  });
  const plan = useQuery({
    queryKey: [...workspaceKey, "import-summary", id],
    enabled: open && !!id,
    gcTime: 0,
    queryFn: ({ signal }) => studentImportApi.state(id, signal),
  });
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
                  {t(
                    item.status === "completed"
                      ? "import.doneTitle"
                      : item.status === "preview"
                        ? "import.draft"
                        : "import.past",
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
                        {item.status === "preview" && (
                          <DateText
                            value={item.expires_at}
                            includeTime
                            label={t("import.expires")}
                          />
                        )}
                        <ImportChanges plan={plan.data} />
                      </>
                    ))}
                </RecordRow>
              ))}
            </ul>
            <Pagination
              offset={offset}
              pageSize={importPageSize}
              count={query.data.length}
              onChange={(value) => {
                select("");
                page(value);
              }}
            />
          </>
        ))}
    </div>
  );
}
