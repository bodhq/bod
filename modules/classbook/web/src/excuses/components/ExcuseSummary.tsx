import type { ExcuseDetail } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import {
  AttachmentButton,
  DateText,
  DetailHeader,
  DetailList,
  DetailSection,
  dateLabel,
  PanelToolbar,
  RecordAttachments,
  RecordShareButton,
  Stack,
  useAuthUser,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";
import { schoolRole } from "@bod/school";

import { ExcuseRequestStatus } from "./ExcuseStatus";

// pro souhrn omluvenky, pro rozpis pouzij ExcuseHourList.
export function ExcuseSummary({
  request,
  children,
}: {
  request: ExcuseDetail;
  children?: ReactNode;
}) {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
  const user = useAuthUser();
  const owner =
    user?.id === request.requested_by && ["student", "parent"].includes(schoolRole(user) ?? "");
  const manager = can("classbook.manage");
  const editable = manager || (owner && can("attendance.request") && request.status === "open");
  const first = request.items[0];
  const last = request.items.at(-1);
  return (
    <Stack spacing="compact">
      <DetailHeader
        title={request.student_name}
        status={<ExcuseRequestStatus status={request.status} />}
        metadata={children}
      />
      <DetailList
        layout="summary"
        items={[
          ...((first && last) || !request.announced_to
            ? [
                {
                  key: "period",
                  kind: "week" as const,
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
              ]
            : []),
          ...(request.announced_from && request.announced_to
            ? [
                {
                  key: "notice",
                  kind: "time" as const,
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
            kind: "date",
            label: t("excuses.submitted"),
            value: <DateText value={request.created_at} label={t("excuses.submitted")} />,
          },
        ]}
      />
      <DetailSection title={t("excuses.requestReason")}>
        <p className="whitespace-pre-wrap wrap-anywhere">
          {request.reason ?? t("notice.reasonUnavailable")}
        </p>
      </DetailSection>
      {(manager || owner || (can("attendance.excuse") && request.can_view_reason)) && (
        <>
          <RecordAttachments
            sourceType="absence_excuse_requests"
            sourceId={request.id}
            sourceLabel={request.student_name}
            embedded
          />
          <PanelToolbar compact>
            {editable && (
              <AttachmentButton
                sourceType="absence_excuse_requests"
                sourceId={request.id}
                sourceLabel={request.student_name}
                label={t("desk.attachments")}
                variant="inline"
                editable
              />
            )}
            <RecordShareButton
              sourceType="absence_excuse_requests"
              sourceId={request.id}
              title={[request.student_name, dateLabel(request.created_at, true)]
                .filter(Boolean)
                .join(", ")}
              status={request.status}
            />
          </PanelToolbar>
        </>
      )}
    </Stack>
  );
}
