"use client";

import { addDays, monday, today } from "@/core/time/school";
import { Button } from "@/core/ui/actions/Button";
import { ChoiceGroup } from "@/core/ui/forms/ChoiceGroup";
import { Input } from "@/core/ui/forms/Input";

export function DayNavigator({
  value,
  onChange,
  compact = false,
  week = false,
}: {
  value: string;
  onChange: (day: string) => void;
  compact?: boolean;
  week?: boolean;
}) {
  return (
    <div className="day-selector">
      <div className="day-navigator" data-compact={compact}>
        <Button
          variant="outline"
          size="icon"
          aria-label={week ? "Předchozí týden" : "Předchozí den"}
          onClick={() => onChange(addDays(value, week ? -7 : -1))}
        >
          ←
        </Button>
        <Input
          className="day-input"
          type="date"
          label={compact ? undefined : "Den výuky"}
          aria-label={compact ? "Den výuky" : undefined}
          fieldWidth="short"
          value={value}
          onChange={(event) => {
            if (event.target.value) onChange(event.target.value);
          }}
        />
        <Button
          variant="outline"
          size="icon"
          aria-label={week ? "Další týden" : "Další den"}
          onClick={() => onChange(addDays(value, week ? 7 : 1))}
        >
          →
        </Button>
        <Button className="day-today" variant="outline" onClick={() => onChange(today())}>
          Dnes
        </Button>
      </div>
      {week && (
        <ChoiceGroup
          label="Den v týdnu"
          value={value}
          onChange={onChange}
          options={Array.from({ length: 7 }, (_, index) => {
            const day = addDays(monday(value), index);
            return {
              value: day,
              label: new Date(`${day}T12:00:00Z`).toLocaleDateString("cs-CZ", {
                timeZone: "Europe/Prague",
                weekday: "short",
                day: "numeric",
                month: "numeric",
              }),
            };
          })}
        />
      )}
    </div>
  );
}
