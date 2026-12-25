import type { RecordValueFormatter, ResourceDefinition, Row } from "../types";

import { DetailHeader, DetailList } from "../../ui/layout/Detail";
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
    <div className="ui-stack">
      <DetailHeader
        title={recordLabel(resource, row, format)}
        metadata={row.code != null ? <ValueText>{String(row.code)}</ValueText> : undefined}
        status={
          status && row.status != null ? (
            <RecordValueContent
              label={format(status, row.status, row)}
              value={resource.getValue?.(status, row)}
              tone={status.optionTones?.[String(row.status)]}
              emphasis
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
            <RecordValueContent
              label={format(field, row[field.name], row)}
              value={resource.getValue?.(field, row)}
              tone={field.optionTones?.[String(row[field.name])]}
              reference={!!field.reference}
            />
          ),
        }))}
      />
    </div>
  );
}
