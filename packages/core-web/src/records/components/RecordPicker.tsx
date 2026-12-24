import type { FieldDefinition, Row } from "../types";

import { useTranslation } from "../../i18n/runtime";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { ChoicePicker } from "../../ui/forms/ChoicePicker";
import { useRecordCatalog } from "../catalog";
import { rowLabel } from "../format";
import { useRecordOptions } from "../hooks/useRecordOptions";
import { useReferenceNames } from "../hooks/useReferenceNames";

// pro vyber zaznamu, pro prime zobrazeni pouzij RecordSummary.
export function RecordPicker({
  resource,
  referenceKey,
  label,
  value,
  onChange,
  multiple = false,
  limit,
  filter,
}: {
  resource: string;
  referenceKey?: FieldDefinition["referenceKey"];
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  multiple?: boolean;
  limit?: number;
  filter?: (row: Row) => boolean;
}) {
  const { t } = useTranslation();
  const { resources } = useRecordCatalog();
  const definition = resources.find((item) => item.id === resource);
  const options = useRecordOptions(resource, referenceKey);
  const names = useReferenceNames([resource]);
  if (!options.allowed) return <p role="status">{t("records.pickerUnavailable", { label })}</p>;
  if (options.isPending) return <LoadingState layout="inline" />;
  if (options.isError)
    return <ErrorState error={options.error} onRetry={() => options.refetch()} />;
  const rows = options.rows.filter((row) => (!filter || filter(row)) && row.is_active !== false);
  const name = (row: Row) => names[resource]?.[String(row.id)] ?? rowLabel(row);
  return (
    <ChoicePicker
      label={label}
      value={value}
      onChange={onChange}
      multiple={multiple}
      limit={limit}
      options={rows.map((row) => ({
        value: String(row.id),
        label: name(row),
        category: definition?.getCategory?.(row, names),
      }))}
      selectedLabels={names[resource]}
    />
  );
}
