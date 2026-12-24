import type { RecordValue } from "../types";

import { ValueText } from "../../ui/layout/ValueText";

// pro hodnotu pole podle jeho definice, pro cely zaznam pouzij RecordSummary.
export function RecordValueContent({
  label,
  value,
  tone,
  reference = false,
  emphasis = false,
}: {
  label: string;
  value?: RecordValue;
  tone?: RecordValue["tone"];
  reference?: boolean;
  emphasis?: boolean;
}) {
  if (reference) return <span className="record-reference-value">{label}</span>;
  return (
    <div className="record-value">
      {value?.description && <span>{value.description}</span>}
      <ValueText emphasis={emphasis} tone={value?.tone ?? tone}>
        {value?.label ?? label}
      </ValueText>
    </div>
  );
}
