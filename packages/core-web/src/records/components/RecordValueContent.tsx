import type { RecordValue } from "../types";

import { Badge } from "../../ui/feedback/Badge";
import { ValueText } from "../../ui/layout/ValueText";

export function RecordValueContent({
  label,
  value,
  tone,
  reference = false,
  supplemental = false,
}: {
  label: string;
  value?: RecordValue;
  tone?: RecordValue["tone"];
  reference?: boolean;
  supplemental?: boolean;
}) {
  if (reference) return <span className="record-reference-value">{label}</span>;
  return (
    <div className="record-value">
      {value?.description && <span>{value.description}</span>}
      {supplemental ? (
        <Badge kind="status" tone={value?.tone ?? tone}>
          {value?.label ?? label}
        </Badge>
      ) : (
        <ValueText tone={value?.tone ?? tone}>{value?.label ?? label}</ValueText>
      )}
    </div>
  );
}
