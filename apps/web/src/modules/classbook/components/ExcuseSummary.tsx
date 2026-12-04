import type { ExcuseDetail } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import { DateBadge } from "@/core/time/DateBadge";
import { BadgeGroup } from "@/core/ui/feedback/Badge";

import { ExcuseRequestStatus } from "./ExcuseStatus";

export function ExcuseSummary({
  request,
  children,
}: {
  request: ExcuseDetail;
  children?: ReactNode;
}) {
  return (
    <div className="excuse-summary">
      <header className="excuse-section">
        <h3 className="font-semibold">{request.student_name}</h3>
        <BadgeGroup>
          <DateBadge value={request.created_at} label="Podáno" />
          <ExcuseRequestStatus status={request.status} />
          {children}
        </BadgeGroup>
      </header>
      <section className="excuse-section">
        <h3 className="ui-eyebrow">Důvod žádosti</h3>
        <p className="whitespace-pre-wrap wrap-anywhere">{request.reason}</p>
      </section>
    </div>
  );
}
