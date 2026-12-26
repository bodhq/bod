import {
  Checkbox,
  DatePicker,
  DateRangePicker,
  FormGrid,
  Panel,
  PanelHeader,
  Slider,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

export function FieldExamples() {
  const { t } = useTranslation("gallery");
  const [day, setDay] = useState("");
  const [period, setPeriod] = useState({ from: "", to: "" });
  const [limit, setLimit] = useState(16);
  return (
    <Panel stack>
      <PanelHeader title={t("moreFields")} />
      <FormGrid>
        <DatePicker value={day} onChange={setDay} label={t("date")} />
        <DateRangePicker value={period} onChange={setPeriod} label={t("period")} presets />
        <Textarea label={t("noteLabel")} rows={2} autoGrow />
        <Slider
          label={t("capacity")}
          min={1}
          max={32}
          value={limit}
          onChange={(event) => setLimit(event.target.valueAsNumber)}
        />
      </FormGrid>
      <Checkbox label={t("notifications")} />
    </Panel>
  );
}
