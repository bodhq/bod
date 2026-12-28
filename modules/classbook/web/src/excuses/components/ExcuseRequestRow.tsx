import type { AbsenceExcuseRequestsRead } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import {
  DateText,
  dateLabel,
  i18n as moduleI18n,
  PanelToolbar,
  RecordRow,
  Skeleton,
  schoolDay,
  useTranslation as useModuleTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { ExcuseRequestStatus } from "./ExcuseStatus";

// pro jednu zadost v seznamu, pri cekani pouzij ExcuseRequestLoading.
export function ExcuseRequestRow({
  request,
  studentName,
  pendingHours,
  period,
  actions,
  open,
  reasonAsTitle = false,
  showStudent = false,
}: {
  request: AbsenceExcuseRequestsRead;
  studentName: string;
  pendingHours?: number;
  period?: { from: string; to: string };
  actions: ReactNode;
  open?: { label: string; onClick: () => void };
  reasonAsTitle?: boolean;
  showStudent?: boolean;
}) {
  const { t } = useModuleTranslation("classbook");
  const displayedPeriod =
    period ??
    (request.announced_from && request.announced_to
      ? { from: request.announced_from, to: request.announced_to }
      : undefined);
  return (
    <ExcuseRequestFrame
      heading={
        reasonAsTitle
          ? request.reason || t(request.announced_to ? "notice.label" : "excuses.detailsTitle")
          : studentName
      }
      open={open}
      badge={<ExcuseRequestStatus status={request.status} />}
      metadata={
        <>
          <DateText value={request.created_at} label={moduleI18n.t("classbook:copy.submitted")} />

          {showStudent && <ValueText kind="person">{studentName}</ValueText>}
        </>
      }
      details={
        (pendingHours != null || displayedPeriod) && (
          <ValueGroup>
            {request.announced_to && <ValueText>{t("notice.label")}</ValueText>}
            {displayedPeriod && (
              <ValueText>
                {schoolDay(displayedPeriod.to) === schoolDay(displayedPeriod.from)
                  ? t("excuses.singleDay", { date: dateLabel(displayedPeriod.from) })
                  : t("excuses.period", {
                      from: dateLabel(displayedPeriod.from),
                      to: dateLabel(displayedPeriod.to),
                    })}
              </ValueText>
            )}
            {pendingHours != null && (
              <ValueText>{t("excuses.pendingLessons", { count: pendingHours })}</ValueText>
            )}
          </ValueGroup>
        )
      }
      reason={!reasonAsTitle ? request.reason : undefined}
      actions={actions}
    />
  );
}

function ExcuseRequestFrame({
  heading,
  open,
  badge,
  metadata,
  reason,
  details,
  actions,
}: {
  heading: ReactNode;
  open?: { label: string; onClick: () => void };
  badge?: ReactNode;
  metadata: ReactNode;
  reason?: ReactNode;
  details?: ReactNode;
  actions: ReactNode;
}) {
  if (open && typeof heading === "string")
    return (
      <RecordRow
        open={open}
        title={heading}
        badge={badge}
        metadata={metadata}
        menu={actions || undefined}
      >
        {details}
        {reason && <p className="excuse-request-reason">{reason}</p>}
      </RecordRow>
    );
  return (
    <RecordRow
      badge={badge}
      title={<span className="excuse-request-title">{heading}</span>}
      metadata={metadata}
      actions={<PanelToolbar compact>{actions}</PanelToolbar>}
    >
      {details}
      {reason && <p className="excuse-request-reason">{reason}</p>}
    </RecordRow>
  );
}

// pri prvnim nacteni zadosti, prazdny seznam odlis samostatne.
export function ExcuseRequestLoading({ reasonAsTitle = false }: { reasonAsTitle?: boolean }) {
  return (
    <ExcuseRequestFrame
      heading={<Skeleton />}
      metadata={
        <>
          <Skeleton variant="value" />
          <Skeleton variant="value" />
          <Skeleton variant="value" />
        </>
      }
      reason={reasonAsTitle ? undefined : <Skeleton />}
      actions={<Skeleton variant="control" />}
    />
  );
}
