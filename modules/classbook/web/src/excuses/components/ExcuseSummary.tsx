import type { ExcuseDetail } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import {
  DateText,
  DetailHeader,
  DetailList,
  DetailSection,
  dateLabel,
  useTranslation,
  ValueText,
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
                <ValueText>
                  {dateLabel(first.starts_at) === dateLabel(last.ends_at)
                    ? dateLabel(first.starts_at)
                    : `${dateLabel(first.starts_at)}–${dateLabel(last.ends_at)}`}
                </ValueText>
              ) : (
                t("excuses.noAccessibleHours")
              ),
          },
          ...(request.announced_from && request.announced_to
            ? [
                {
                  key: "notice",
                  label: t("notice.period"),
                  value: (
                    <>
                      <DateText value={request.announced_from} includeTime />
                      {" – "}
                      <DateText value={request.announced_to} includeTime />
                    </>
                  ),
                },
              ]
            : []),
          {
            key: "submitted",
            label: t("excuses.submitted"),
            value: <DateText value={request.created_at} label={t("excuses.submitted")} />,
          },
        ]}
      />
      <DetailSection title={t("excuses.requestReason")}>
        <p className="whitespace-pre-wrap wrap-anywhere">{request.reason}</p>
      </DetailSection>
    </div>
  );
}
