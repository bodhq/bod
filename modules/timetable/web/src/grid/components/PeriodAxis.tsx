import type { ReactNode } from "react";

import { PeriodMarker } from "./PeriodMarker";

export function PeriodAxis({
  position,
  children,
}: {
  position?: number | null;
  children: ReactNode;
}) {
  return (
    <>
      <div className="timetable-period-axis">
        <PeriodMarker position={position} />
      </div>
      <span>{children}</span>
    </>
  );
}
