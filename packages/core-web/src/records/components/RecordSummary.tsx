import type { RecordValueFormatter, ResourceDefinition, Row } from "../types";

import { DetailHeader, DetailList } from "../../ui/layout/Detail";
import { Stack } from "../../ui/layout/Flow";
import { ValueText } from "../../ui/layout/ValueText";
import { isTextField } from "../fields";
import { recordLabel } from "../format";
import { RecordValueContent } from "./RecordValueContent";

// identita zaznamu a jeho podrobnosti bez technickych popisku
// pro strucne shrnuti jednoho zaznamu, pro upravu pouzij formular.
export function RecordSummary({
  resource,
  row,
  format,
}: {
  resource: ResourceDefinition;
  row: Row;
  format: RecordValueFormatter;
}) {
  const metadata = new Set([
    ...(resource.getLabel || !resource.listFields?.length ? [] : [resource.listFields[0]]),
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
  return (
    <Stack>
      <DetailHeader
        title={recordLabel(resource, row, format)}
        metadata={row.code != null ? <ValueText>{String(row.code)}</ValueText> : undefined}
        status={
          status && row.status != null ? (
            <RecordValueContent
              resource={resource}
              field={status}
              row={row}
              format={format}
              variant="status"
            />
          ) : undefined
        }
      />
      <DetailList
        items={fields.map((field) => ({
          key: field.name,
          label: field.label,
          fullWidth: isTextField(field.name),
          value: isTextField(field.name) ? (
            format(field, row[field.name], row)
          ) : (
            <RecordValueContent resource={resource} field={field} row={row} format={format} />
          ),
        }))}
      />
    </Stack>
  );
}
