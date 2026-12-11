import {
  DateText,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { formApi } from "../api";

export function FormProgress({ id }: { id: string }) {
  const { t } = useTranslation("forms");
  const [offset, setOffset] = useState(0);
  const query = useQuery({
    queryKey: ["forms", "progress", id, offset],
    queryFn: ({ signal }) => formApi.progress(id, offset, signal),
  });
  return (
    <DetailSection title={t("progress")}>
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <>
          <DetailList
            items={[
              { key: "expected", label: t("expected"), value: query.data.expected_count },
              { key: "submitted", label: t("submittedCount"), value: query.data.submitted_count },
              { key: "missing", label: t("missingCount"), value: query.data.missing_count },
            ]}
          />
          {!query.data.missing.length ? (
            <EmptyState title={t("allResponded")} />
          ) : (
            <ul>
              {query.data.missing.map((person) => (
                <li key={person.id}>{person.name || t("unknownPerson")}</li>
              ))}
            </ul>
          )}
          <Pagination
            offset={offset}
            count={query.data.missing.length}
            total={query.data.matched_count}
            pending={query.isFetching}
            onChange={setOffset}
          />
        </>
      )}
    </DetailSection>
  );
}

export function ResponseHistory({
  versionId,
  responseId,
}: {
  versionId: string;
  responseId: string;
}) {
  const { t } = useTranslation("forms");
  const [offset, setOffset] = useState(0);
  const query = useQuery({
    queryKey: ["forms", "response-history", versionId, responseId, offset],
    queryFn: ({ signal }) => formApi.history(versionId, responseId, offset, signal),
  });
  return (
    <DetailSection title={t("responseHistory")}>
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <>
          <ul className="ui-plain-list">
            {query.data.map((item) => (
              <li key={item.id}>
                <strong>
                  {t(item.action === "edit" ? "responseEdited" : "responseWithdrawn")}
                </strong>
                <p>{item.changed_by_name}</p>
                <DateText value={item.created_at} includeTime />
              </li>
            ))}
          </ul>
          <Pagination
            offset={offset}
            count={query.data.length}
            pending={query.isFetching}
            onChange={setOffset}
          />
        </>
      )}
    </DetailSection>
  );
}
