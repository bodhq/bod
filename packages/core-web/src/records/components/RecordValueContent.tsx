import type { RecordValue } from "../types";

import { Badge } from "../../ui/feedback/Badge";

export function RecordValueContent({
  label,
  value,
  tone,
  reference = false,
  variant = "soft",
}: {
  label: string;
  value?: RecordValue;
  tone?: RecordValue["tone"];
  reference?: boolean;
  variant?: "soft" | "plain";
}) {
  if (reference) return <span className="record-reference-value">{label}</span>;
  return (
    <div className="record-value">
      {value?.description && <span>{value.description}</span>}
      <Badge tone={value?.tone ?? tone} variant={variant}>
        {value?.label ?? label}
      </Badge>
    </div>
  );
}
