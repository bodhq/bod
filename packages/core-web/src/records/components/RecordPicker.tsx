import type { Row } from "../types";

import { useTranslation } from "../../i18n/runtime";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { ChoicePicker } from "../../ui/forms/ChoicePicker";
import { rowLabel } from "../format";
import { useRecordOptions, useReferenceNames } from "../hooks";

export function RecordPicker({
  resource,
  label,
  value,
  onChange,
  multiple = false,
  filter,
}: {
  resource: string;
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  multiple?: boolean;
  filter?: (row: Row) => boolean;
}) {
  const { t } = useTranslation();
  const options = useRecordOptions(resource);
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
      options={rows.map((row) => ({ value: String(row.id), label: name(row) }))}
      selectedLabels={names[resource]}
    />
  );
}
