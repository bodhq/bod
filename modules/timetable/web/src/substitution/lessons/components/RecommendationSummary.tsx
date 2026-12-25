import type { SubstituteRecommendations } from "@bod/api-client";

import { DetailList, DisclosureSummary, useTranslation } from "@bod/core";

import { rejectionSummary, rejectionTitle } from "../../reasons";

export function RecommendationSummary({ result }: { result: SubstituteRecommendations }) {
  const { t } = useTranslation("timetable");
  const { limit, reasons } = rejectionSummary(result);
  return (
    <>
      {limit && <p>{t(limit)}</p>}
      {reasons.length ? (
        <details open={!result.candidates.length}>
          <DisclosureSummary>
            {t("substitute.rejections", { count: result.evaluated_candidates })}
          </DisclosureSummary>
          <div className="ui-stack">
            <DetailList
              items={reasons.map(([code, count]) => ({
                key: code,
                label: t(rejectionTitle(code)),
                value: count,
              }))}
            />
            <p>{t("substitute.overlap")}</p>
          </div>
        </details>
      ) : (
        <p>{t("substitute.evaluated", { count: result.evaluated_candidates })}</p>
      )}
    </>
  );
}
