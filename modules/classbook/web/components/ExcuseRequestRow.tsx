import type { AbsenceExcuseRequestsRead } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import { Badge, BadgeGroup, DateBadge, dateLabel, schoolDay } from "@bod/core";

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
    <li className="excuse-request-row" data-reason-title={reasonAsTitle || undefined}>
      <div className="excuse-summary-heading excuse-request-heading">
        <h3 className="font-semibold">{reasonAsTitle ? request.reason : studentName}</h3>
      </div>
      <BadgeGroup className="excuse-request-metadata">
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
      </BadgeGroup>
      {!reasonAsTitle && <p className="excuse-request-reason">{request.reason}</p>}
      <div className="excuse-actions excuse-request-actions">{actions}</div>
    </li>
  );
}
