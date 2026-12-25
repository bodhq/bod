import type { EnrollmentTransferPreviewRequest } from "@bod/api-client";
import type { ReactNode } from "react";
import type { EnrollmentImpactProps } from "./EnrollmentImpacts";

import {
  DetailSection,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  PAGE_SIZE,
  usePageSeries,
  useTranslation,
} from "@bod/core";

interface ImpactResult {
  preview_revision: string;
  preview_confirmation_available: boolean;
  scope: string;
  total: number;
}

// pro kontrolu dopadu zmeny zarazeni, seznam zaku ponech dostupny.
export function EnrollmentImpactReview<T extends ImpactResult>({
  request,
  preview,
  disabled,
  agenda,
  title,
  description,
  load,
  count,
  merge,
  children,
}: EnrollmentImpactProps & {
  agenda: string;
  title: string;
  description: string;
  load: (
    body: EnrollmentTransferPreviewRequest & { expected_preview_revision: string },
    query: { offset: number; limit: number },
    signal: AbortSignal,
  ) => Promise<T>;
  merge: (pages: [T, ...T[]]) => T;
  count: (data: T) => number;
  children: (data: T) => ReactNode;
}) {
  const { t } = useTranslation("school");

  const body = { ...request, expected_preview_revision: preview.preview_revision };
  const query = usePageSeries(
    (offset) => ({
      queryKey: [agenda, "enrollment-impact", body, offset, PAGE_SIZE],
      queryFn: ({ signal }) => load(body, { offset, limit: PAGE_SIZE }, signal),
      enabled: !disabled,
      gcTime: 0,
    }),
    {
      size: PAGE_SIZE,
      revision: (page) => page.preview_revision,
      count,
      total: (page) => page.total,
      merge,
    },
  );
  const current = query.data?.preview_revision === preview.preview_revision;
  return (
    <DetailSection title={title}>
      <div className="ui-stack">
        <p>{description}</p>
        {disabled ? (
          <p role="status">{t("agendaImpact.refresh")}</p>
        ) : query.isPending ? (
          <LoadingState />
        ) : query.error ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : (
          query.data &&
          (!current ? (
            <p role="alert">{t("agendaImpact.refresh")}</p>
          ) : (
            <>
              <p>
                {t(
                  query.data.scope.startsWith("own_")
                    ? "agendaImpact.ownScope"
                    : "agendaImpact.allScope",
                )}
              </p>

              {preview.confirmation_available && !query.data.preview_confirmation_available && (
                <p role="alert">{t("agendaImpact.refresh")}</p>
              )}
              {count(query.data) ? (
                children(query.data)
              ) : (
                <EmptyState title={t("agendaImpact.empty")} />
              )}
              <LoadMore {...query.continuation} />
            </>
          ))
        )}
      </div>
    </DetailSection>
  );
}
