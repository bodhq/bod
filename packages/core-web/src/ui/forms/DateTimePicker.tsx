import { useTranslation } from "../../i18n/runtime";
import { DatePicker } from "./DatePicker";
import { Input } from "./Input";

export function DateTimePicker({
  label,
  value,
  onChange,
  required,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [day = "", time = ""] = value.split("T");
  return (
    <fieldset className="ui-stack" disabled={disabled}>
      <legend>{label}</legend>
      <div className="ui-form-grid">
        <DatePicker
          label={t("date.label")}
          value={day}
          onChange={(next) => onChange(`${next}T${time || "08:00"}`)}
          required={required}
          disabled={disabled}
        />
        <Input
          label={t("date.clockTime")}
          type="time"
          value={time}
          onChange={(event) => onChange(`${day}T${event.target.value}`)}
          required={required}
          disabled={disabled}
        />
      </div>
    </fieldset>
  );
}
