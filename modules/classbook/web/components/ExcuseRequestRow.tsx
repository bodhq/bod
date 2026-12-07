import type { AbsenceExcuseRequestsRead } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import { Badge, DateBadge, dateLabel, RecordRow, Skeleton, schoolDay } from "@bod/core";

import { ExcuseRequestStatus } from "./ExcuseStatus";

export function ExcuseRequestRow({
  request,
  studentName,
  pendingHours,
  period,
  actions,
  reasonAsTitle = false,
  showStudent = false,
}: {
  request: AbsenceExcuseRequestsRead;
  studentName: string;
  pendingHours?: number;
  period?: { from: string; to: string };
  actions: ReactNode;
  reasonAsTitle?: boolean;
  showStudent?: boolean;
}) {
  return (
    <ExcuseRequestFrame
      heading={reasonAsTitle ? request.reason : studentName}
      metadata={
        <>
          <DateBadge value={request.created_at} label="Podáno" />
          <ExcuseRequestStatus status={request.status} />
          {showStudent && <Badge kind="person">{studentName}</Badge>}
          {pendingHours != null && <Badge>K rozhodnutí: {pendingHours} hod.</Badge>}
          {period && (
            <Badge kind="date" title="Období absence">
              Absence: {dateLabel(period.from)}
              {schoolDay(period.to) !== schoolDay(period.from) && `–${dateLabel(period.to)}`}
            </Badge>
          )}
        </>
      }
      reason={!reasonAsTitle ? request.reason : undefined}
      actions={actions}
    />
  );
}

function ExcuseRequestFrame({
  heading,
  metadata,
  reason,
  actions,
}: {
  heading: ReactNode;
  metadata: ReactNode;
  reason?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <RecordRow
      title={<span className="excuse-request-title">{heading}</span>}
      metadata={metadata}
      actions={<div className="excuse-actions">{actions}</div>}
    >
      {reason && <p className="excuse-request-reason">{reason}</p>}
    </RecordRow>
  );
}

export function ExcuseRequestLoading({ reasonAsTitle = false }: { reasonAsTitle?: boolean }) {
  return (
    <ExcuseRequestFrame
      heading={<Skeleton />}
      metadata={
        <>
          <Skeleton variant="badge" />
          <Skeleton variant="badge" />
          <Skeleton variant="badge" />
        </>
      }
      reason={reasonAsTitle ? undefined : <Skeleton />}
      actions={<Skeleton variant="control" />}
    />
  );
}
