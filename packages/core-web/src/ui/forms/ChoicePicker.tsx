import { useTranslation } from "../../i18n/runtime";
import { Button } from "../actions/Button";
import { RecordRow } from "../layout/RecordRow";
import { Select } from "./Select";

export interface PickerChoice {
  value: string;
  label: string;
}
export function ChoicePicker({
  label,
  options,
  value,
  onChange,
  multiple = false,
  selectedLabels = {},
}: {
  label: string;
  options: PickerChoice[];
  value: string[];
  onChange: (value: string[]) => void;
  multiple?: boolean;
  selectedLabels?: Record<string, string>;
}) {
  const { t } = useTranslation();
  const labels = new Map(options.map((item) => [item.value, item.label]));
  return (
    <div className="ui-stack">
      <Select
        label={label}
        value={multiple ? "" : (value[0] ?? "")}
        required={!multiple}
        searchable
        onValueChange={(id) =>
          onChange(id ? (multiple ? [...new Set([...value, id])] : [id]) : multiple ? value : [])
        }
      >
        <option value="">{t("records.pickerChoose")}</option>
        {options
          .filter((item) => !multiple || !value.includes(item.value))
          .map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
      </Select>
      {multiple && value.length > 0 && (
        <ul className="ui-plain-list">
          {value.map((id) => (
            <RecordRow
              key={id}
              title={labels.get(id) || selectedLabels[id] || t("records.pickerUnknown")}
              actions={
                <Button
                  variant="secondary"
                  onClick={() => onChange(value.filter((item) => item !== id))}
                >
                  {t("common.remove")}
                </Button>
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
}
