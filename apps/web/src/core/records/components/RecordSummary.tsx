import type { FieldDefinition, ResourceDefinition, Row } from "../types";

import { Badge } from "@/core/ui/feedback/Badge";

import { isTextField } from "../fields";
import { rowLabel } from "../format";

/** Present a record's identity and useful facts without exposing storage metadata. */
export function RecordSummary({
  resource,
  row,
  format,
}: {
  resource: ResourceDefinition;
  row: Row;
  format: (field: FieldDefinition, value: unknown) => string;
}) {
  const metadata = new Set([
    "id",
    "created_by",
    "updated_by",
    "created_at",
    "updated_at",
    "name",
    "code",
    "status",
  ]);
  const fields = resource.readFields.filter(
    (field) => !metadata.has(field.name) && row[field.name] != null,
  );
  const status = resource.readFields.find((field) => field.name === "status");
  const start = fields.find((field) =>
    ["starts_on", "valid_from", "starts_at"].includes(field.name),
  );
  const end = fields.find((field) => ["ends_on", "valid_to", "ends_at"].includes(field.name));
  const renderField = (field: FieldDefinition) => (
    <div key={field.name}>
      <dt>{field.label}</dt>
      <dd>
        {isTextField(field.name) ? (
          format(field, row[field.name])
        ) : (
          <Badge>{format(field, row[field.name])}</Badge>
        )}
      </dd>
    </div>
  );
  return (
    <div className="ui-stack mt-5">
      <header className="record-summary-identity">
        <p className="font-semibold text-lg">{rowLabel(row) || resource.title}</p>
        {row.code != null && <Badge>Kód {String(row.code)}</Badge>}
        {status && row.status != null && <Badge>{format(status, row.status)}</Badge>}
      </header>
      {start && end && (
        <dl className="record-summary-period" aria-label="Období platnosti">
          {[start, end].map(renderField)}
        </dl>
      )}
      <dl className="record-summary-facts">
        {fields
          .filter((field) => !(start && end && (field === start || field === end)))
          .map(renderField)}
      </dl>
    </div>
  );
}
