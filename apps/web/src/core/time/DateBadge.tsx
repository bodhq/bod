import { Badge } from "@/core/ui/feedback/Badge";

import { dateLabel } from "./school";

/** A short visible date; the context and precise instant remain in the tooltip. */
export function DateBadge({ value, label = "Datum" }: { value: string; label?: string }) {
  return (
    <Badge kind="date" title={`${label}: ${dateLabel(value, value.length !== 10)}`}>
      <time dateTime={value}>{dateLabel(value)}</time>
    </Badge>
  );
}
