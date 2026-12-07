import type { ExcuseDetail } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import {
  Badge,
  DateBadge,
  DetailHeader,
  DetailList,
  DetailSection,
  dateLabel,
  useTranslation,
} from "@bod/core";

import { ExcuseRequestStatus } from "./ExcuseStatus";

export function ExcuseSummary({
  request,
  children,
}: {
  request: ExcuseDetail;
  children?: ReactNode;
}) {
  const { t } = useTranslation("classbook");
  const first = request.items[0];
  const last = request.items.at(-1);
  return (
    <div className="ui-stack">
      <DetailHeader
        title={request.student_name}
        status={<ExcuseRequestStatus status={request.status} />}
        metadata={children}
      />
      <DetailList
        items={[
          {
            key: "period",
            label: t("excuses.absencePeriod"),
            value:
              first && last ? (
                <Badge variant="plain" kind="date">
                  {dateLabel(first.starts_at) === dateLabel(last.ends_at)
                    ? dateLabel(first.starts_at)
                    : `${dateLabel(first.starts_at)}–${dateLabel(last.ends_at)}`}
                </Badge>
              ) : (
                t("excuses.noAccessibleHours")
              ),
          },
          {
            key: "submitted",
            label: t("excuses.submitted"),
            value: (
              <DateBadge
                value={request.created_at}
                label={t("excuses.submitted")}
                variant="plain"
              />
            ),
          },
        ]}
      />
      <DetailSection title={t("excuses.requestReason")}>
        <p className="whitespace-pre-wrap wrap-anywhere">{request.reason}</p>
      </DetailSection>
    </div>
  );
}
