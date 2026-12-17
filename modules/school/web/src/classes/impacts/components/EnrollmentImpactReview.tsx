import type { EnrollmentTransferPreviewRequest } from "@bod/api-client";
import type { ReactNode } from "react";
import type { EnrollmentImpactProps } from "./EnrollmentImpacts";

import {
  DetailSection,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

interface ImpactResult {
  preview_revision: string;
  preview_confirmation_available: boolean;
  scope: string;
  total: number;
}

export function EnrollmentImpactReview<T extends ImpactResult>({
  request,
  preview,
  disabled,
  agenda,
  title,
  description,
  load,
  count,
  children,
}: EnrollmentImpactProps & {
  agenda: string;
  title: string;
  description: string;
  load: (
    body: EnrollmentTransferPreviewRequest & { expected_preview_revision: string },
    offset: number,
    signal: AbortSignal,
  ) => Promise<T>;
  count: (data: T) => number;
  children: (data: T) => ReactNode;
}) {
  const { t } = useTranslation("school");
  const [offset, setOffset] = useState(0);
  const body = { ...request, expected_preview_revision: preview.preview_revision };
  const query = useQuery({
    queryKey: [agenda, "enrollment-impact", body, offset],
    queryFn: ({ signal }) => load(body, offset, signal),
    enabled: !disabled,
    gcTime: 0,
  });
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
              <Pagination
                offset={offset}
                pageSize={30}
                count={count(query.data)}
                total={query.data.total}
                onChange={setOffset}
                pending={query.isFetching}
              />
            </>
          ))
        )}
      </div>
    </DetailSection>
  );
}
