import type { ReactNode } from "react";

import { ProgressMeter } from "@bod/core";

export function RosterProgress({
  label,
  done,
  total,
  children,
}: {
  label: string;
  done: number;
  total: number;
  children?: ReactNode;
}) {
  return (
    <div className="grading-toolbar">
      <div className="grading-progress">
        <strong aria-live="polite">{label}</strong>
        <ProgressMeter label={label} value={done} max={total} />
      </div>
      {children}
    </div>
  );
}
