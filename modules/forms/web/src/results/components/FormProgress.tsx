import {
  DateText,
  DetailSection,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  PAGE_SIZE,
  ProgressMeter,
  usePagedRows,
  usePageSeries,
  useTranslation,
} from "@bod/core";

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

  const query = usePageSeries(
    (offset) => ({
      queryKey: ["forms", "progress", id, offset],
      queryFn: ({ signal }) => formApi.progress(id, offset, signal),
    }),
    {
      size: PAGE_SIZE,
      count: (p) => p.missing.length,
      total: (p) => p.matched_count,
      merge: (pages) => ({ ...pages[0], missing: pages.flatMap((p) => p.missing) }),
    },
  );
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
              <LoadMore {...query.continuation} />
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

  const query = usePagedRows(
    (offset) => ({
      queryKey: ["forms", "response-history", versionId, responseId, offset],
      queryFn: ({ signal }) => formApi.history(versionId, responseId, offset, signal),
    }),
    PAGE_SIZE,
  );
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
          <LoadMore {...query.continuation} />
        </>
      )}
    </DetailSection>
  );
}
