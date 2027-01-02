import { useTranslation } from "../../i18n/runtime";
import { Select } from "./Select";
import { SelectionPicker } from "./SelectionPicker";

export interface PickerChoice {
  value: string;
  category?: string;
  label: string;
}

// pro vyber ze seznamu s prepinatelnym poctem voleb, pro par viditelnych moznosti pouzij
// ChoiceGroup.
export function ChoicePicker({
  label,
  options,
  value,
  onChange,
  multiple = false,
  limit,
  selectedLabels = {},
}: {
  label: string;
  options: PickerChoice[];
  value: string[];
  onChange: (value: string[]) => void;
  multiple?: boolean;
  limit?: number;
  selectedLabels?: Record<string, string>;
}) {
  const { t } = useTranslation();
  if (multiple)
    return (
      <SelectionPicker
        limit={limit}
        {...{ label, value, onChange, options, selectedLabels }}
        bulk
      />
    );
  return (
    <Select
      label={label}
      value={value[0] ?? ""}
      required
      searchable
      onValueChange={(id) => onChange(id ? [id] : [])}
    >
      <option value="">{t("records.pickerChoose")}</option>
      {options.map((item) => (
        <option data-category={item.category} key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </Select>
  );
}
