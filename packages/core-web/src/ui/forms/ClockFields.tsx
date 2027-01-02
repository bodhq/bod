import { useRef } from "react";

import { useTranslation } from "../../i18n/runtime";
import { ChoiceGroup } from "./ChoiceGroup";
import { Input } from "./Input";

export type Clock = { hour: string; minute: string };

function options(count: number, step: number) {
  return Array.from({ length: count }, (_, index) => {
    const value = String(index * step).padStart(2, "0");
    return { label: value, value };
  });
}

const hours = options(24, 1);
const minutes = options(12, 5);

function segment(value: string, limit: number) {
  return /^\d{1,2}$/.test(value) && Number(value) < limit ? value.padStart(2, "0") : "";
}

export function clockValue({ hour, minute }: Clock) {
  const h = segment(hour, 24);
  const m = segment(minute, 60);
  return h && m ? `${h}:${m}` : "";
}

export function readClock(time: string): Clock {
  const [hour, minute] = time.split(":");
  return { hour: hour || "08", minute: minute || "00" };
}

// pro vstupy hodin a minut uvnitr vyberu casu, samostatne pouzij TimePicker.
export function ClockInputs({
  clock,
  onChange,
}: {
  clock: Clock;
  onChange: (clock: Clock) => void;
}) {
  const { t } = useTranslation();
  const minuteInput = useRef<HTMLInputElement>(null);
  function input(part: keyof Clock, limit: number) {
    const raw = clock[part];
    const formatted = segment(raw, limit);
    const change = (value: string) => onChange({ ...clock, [part]: value });
    return (
      <Input
        ref={part === "minute" ? minuteInput : undefined}
        aria-label={t(part === "hour" ? "date.hour" : "date.minute")}
        value={raw}
        inputMode="numeric"
        autoComplete="off"
        placeholder="00"
        maxLength={2}
        error={!!raw && !formatted}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={(event) => {
          const value = event.currentTarget.value;
          if (value.length === 1) change(value.padStart(2, "0"));
        }}
        onPaste={(event) => {
          const match = /^(\d{1,2}):?(\d{2})$/.exec(event.clipboardData.getData("text").trim());
          if (!match?.[1] || !match[2]) return;
          event.preventDefault();
          onChange({ hour: match[1].padStart(2, "0"), minute: match[2] });
        }}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (!/^\d{0,2}$/.test(value)) return;
          change(value);
          if (part === "hour" && value.length === 2 && segment(value, limit))
            minuteInput.current?.focus();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && part === "hour") {
            event.preventDefault();
            minuteInput.current?.focus();
          }
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          const delta = event.key === "ArrowUp" ? 1 : -1;
          change(String((Number(formatted) + limit + delta) % limit).padStart(2, "0"));
        }}
      />
    );
  }
  return (
    <div className="ui-clock-inputs">
      {input("hour", 24)}
      <span aria-hidden="true" />
      {input("minute", 60)}
    </div>
  );
}

// pro skupinu casovych poli, pro vyber dne pouzij Calendar.
export function ClockFields({
  clock,
  error,
  onChange,
}: {
  clock: Clock;
  error: string;
  onChange: (clock: Clock) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="ui-clock">
      <ClockInputs clock={clock} onChange={onChange} />
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <ChoiceGroup
        label={t("date.hour")}
        showLabel
        layout="grid"
        options={hours}
        value={segment(clock.hour, 24)}
        onChange={(hour) => onChange({ ...clock, hour })}
      />
      <ChoiceGroup
        label={t("date.minute")}
        showLabel
        layout="grid"
        options={minutes}
        value={segment(clock.minute, 60)}
        onChange={(minute) => onChange({ ...clock, minute })}
      />
    </div>
  );
}
