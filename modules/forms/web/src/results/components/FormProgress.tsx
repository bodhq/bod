import {
  DateText,
  DetailSection,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  ProgressMeter,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { formApi } from "../../library/api";

export function FormProgress({
  id,
  people,
  draft,
}: {
  id: string;
  people: boolean;
  draft: boolean;
}) {
  const { t } = useTranslation("forms");
  const [offset, setOffset] = useState(0);
  const query = useQuery({
    queryKey: ["forms", "progress", id, offset],
    queryFn: ({ signal }) => formApi.progress(id, offset, signal),
  });
  return (
    <div className="form-progress">
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <>
          {!draft && (
            <div className="form-collection-summary">
              <strong>
                {t("library.total", {
                  submitted: query.data.submitted_count,
                  total: query.data.expected_count,
                })}
              </strong>
              <ProgressMeter
                value={query.data.submitted_count}
                max={query.data.expected_count}
                label={t("progress")}
              />
            </div>
          )}
          {people && (
            <DetailSection
              title={t(draft ? "library.recipients" : "library.waiting", {
                count: query.data.missing_count,
              })}
            >
              {!query.data.missing_count ? (
                <EmptyState title={t("allResponded")} />
              ) : (
                <ul className="form-missing">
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
            </DetailSection>
          )}
        </>
      )}
    </div>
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
