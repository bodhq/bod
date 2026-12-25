import { DetailSection, ErrorState, LoadingState, useTranslation } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { classbookQueries } from "../../workspace/queries";
import { ExcuseHourList } from "./ExcuseHourList";
import { ExcuseSummary } from "./ExcuseSummary";

// pro obsah omluvenky, stav zadosti zobraz pres ExcuseRequestStatus.
export function ExcuseDetails({ id }: { id: string }) {
  const { t } = useTranslation("classbook");
  const query = useQuery(classbookQueries.excuseDetail(id));
  if (query.isPending) return <LoadingState layout="detail" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  return (
    <div className="ui-stack">
      <ExcuseSummary request={query.data} />
      <DetailSection title={t("excuses.decisionsTitle")}>
        <ExcuseHourList items={query.data.items} status={query.data.status} />
      </DetailSection>
      {!query.data.items.length && (
        <p>
          {t(
            query.data.announced_to
              ? query.data.status === "withdrawn"
                ? "notice.withdrawn"
                : query.data.status === "closed"
                  ? "notice.noAbsences"
                  : "notice.noRecordedHours"
              : "excuses.noAccessibleHours",
          )}
        </p>
      )}
    </div>
  );
}
