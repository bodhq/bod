import {
  Checkbox,
  ChoiceGroup,
  DatePicker,
  DateRangePicker,
  FormGrid,
  Panel,
  PanelHeader,
  Select,
  Slider,
  SwitchField,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

export function FieldExamples({ states }: { states: boolean }) {
  const { t } = useTranslation("specimen");
  const [day, setDay] = useState("");
  const [period, setPeriod] = useState({ from: "", to: "" });
  const [limit, setLimit] = useState(16);
  const [room, setRoom] = useState("A12");
  const [notifications, setNotifications] = useState(false);
  const [reminder, setReminder] = useState(true);
  const [availability, setAvailability] = useState("available");
  const capacity = { min: 1, max: 32, value: limit };
  return (
    <Panel stack>
      <PanelHeader title={t("moreFields")} />
      <FormGrid>
        <DatePicker value={day} onChange={setDay} label={t("date")} />
        <DateRangePicker value={period} onChange={setPeriod} label={t("period")} presets />
        <Select label={t("room")} value={room} onValueChange={setRoom}>
          <optgroup label={t("classrooms")}>
            <option value="A12">{t("roomNumber", { number: "A12" })}</option>
            <option value="B14">{t("roomNumber", { number: "B14" })}</option>
          </optgroup>
          <optgroup label={t("labs")}>
            <option value="C20">{t("scienceLab")}</option>
            <option value="D10">{t("languageLab")}</option>
          </optgroup>
        </Select>
        <Slider
          label={t("capacity")}
          {...capacity}
          onChange={(event) => setLimit(event.target.valueAsNumber)}
        />
      </FormGrid>
      <Textarea label={t("noteLabel")} rows={2} autoGrow />
      <ChoiceGroup
        layout="cards"
        label={t("roomFilter")}
        showLabel
        value={availability}
        onChange={setAvailability}
        options={[
          { value: "available", label: t("availableRooms"), description: t("availableHint") },
          { value: "all", label: t("allRooms"), description: t("allRoomsHint") },
        ]}
      />
      <SwitchField
        label={t("reminder")}
        description={t("reminderHint")}
        checked={reminder}
        onChange={setReminder}
      />
      <Checkbox
        label={t("notifications")}
        checked={notifications}
        onChange={(event) => setNotifications(event.target.checked)}
      />
      {states && (
        <FormGrid>
          <Checkbox label={t("disabled")} disabled checked={notifications} />
          <SwitchField
            label={t("disabled")}
            disabled
            checked={notifications}
            onChange={setNotifications}
          />
          <Slider label={t("disabled")} {...capacity} disabled />
        </FormGrid>
      )}
    </Panel>
  );
}
