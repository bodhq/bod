import type { CSSProperties, ReactNode } from "react";

// znacka bodu na casove ose. cislo uvadej jen u zname pozice, postup popis i textem.
export function TimelineMarker({
  children,
  className,
  progress,
}: {
  children?: ReactNode;
  className?: string;
  progress?: number;
}) {
  return (
    <span
      className={className ? `ui-timeline-marker ${className}` : "ui-timeline-marker"}
      data-running={progress != null || undefined}
      style={
        progress == null
          ? undefined
          : ({
              "--period-progress": `${Math.min(1, Math.max(0, progress)) * 100}%`,
            } as CSSProperties)
      }
    >
      {children}
    </span>
  );
}
