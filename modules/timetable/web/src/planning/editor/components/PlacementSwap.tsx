import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import { Dialog, FormActions, Select, useTranslation } from "@bod/core";
import { useState } from "react";

import { weekdays } from "../../../grid/names";

export function PlacementSwap({
  model,
  onClose,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  onClose: () => void;
}) {
  const { t } = useTranslation("timetable");
  const [baseline] = useState({
    entries: model.entries,
    revision: model.data.overview?.revision ?? "",
  });
  const [first, setFirst] = useState(""),
    [second, setSecond] = useState("");
  const options = baseline.entries.filter((row) => !row.is_locked);
  const valid = first && second && first !== second;
  return (
    <Dialog open title={t("commands.swap")} description={t("commands.swapHint")} onClose={onClose}>
      <div className="ui-stack">
        {(
          [
            { label: t("commands.first"), value: first, change: setFirst },
            { label: t("commands.second"), value: second, change: setSecond },
          ] as const
        ).map((field) => (
          <Select
            key={field.label}
            searchable
            label={field.label}
            value={field.value}
            onValueChange={field.change}
          >
            <option value="">{t("placement.chooseAssignment")}</option>
            {options.map((row) => (
              <option key={row.id} value={row.id}>
                {model.label(
                  model.assignments.find((a) => a.id === row.teaching_assignment_id) ?? {},
                )}
                {", "}
                {model.name(
                  row.cycle_week_id,
                  "teaching_cycle_weeks",
                  t("loads.week", { code: "" }),
                )}
                {", "}
                {weekdays()[row.day_of_week - 1]}{" "}
                {String(model.slots.find((s) => s.id === row.time_slot_id)?.start_time ?? "").slice(
                  0,
                  5,
                )}
              </option>
            ))}
          </Select>
        ))}
        <FormActions
          onCancel={onClose}
          disabled={!valid}
          submitLabel={t("commands.preview")}
          onSubmit={() => {
            const a = options.find((row) => row.id === first),
              b = options.find((row) => row.id === second);
            if (a && b) {
              model.reviewRows(
                [
                  { ...a, day_of_week: b.day_of_week, time_slot_id: b.time_slot_id },
                  { ...b, day_of_week: a.day_of_week, time_slot_id: a.time_slot_id },
                ],
                [],
                baseline.revision,
                baseline.entries,
              );
              onClose();
            }
          }}
        />
      </div>
    </Dialog>
  );
}
