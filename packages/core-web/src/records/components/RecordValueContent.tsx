import type { FieldDefinition, RecordValueFormatter, ResourceDefinition, Row } from "../types";

import { ValueText } from "../../ui/layout/ValueText";

// pro hodnotu pole podle jeho definice, pro cely zaznam pouzij RecordSummary.
export function RecordValueContent({
  resource,
  field,
  row,
  format,
  variant = "field",
}: {
  resource: ResourceDefinition;
  field: FieldDefinition;
  row: Row;
  format: RecordValueFormatter;
  variant?: "field" | "status";
}) {
  const raw = row[field.name];
  const label = format(field, raw, row);
  if (variant === "field" && field.reference)
    return <span className="record-reference-value">{label}</span>;
  const value = resource.getValue?.(field, row);
  const tone = value?.tone ?? field.optionTones?.[String(raw)];
  return (
    <div className="record-value">
      {value?.description && <span>{value.description}</span>}
      <ValueText emphasis={variant === "status"} tone={tone}>
        {value?.label ?? label}
      </ValueText>
    </div>
  );
}
